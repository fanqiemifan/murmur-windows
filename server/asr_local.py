"""Local speech recognition for the Windows port, using faster-whisper (CTranslate2).

The macOS original runs Cohere Transcribe 2.0 on MLX. MLX only exists for Apple silicon, so this port
swaps the engine behind the same interface: 16 kHz mono PCM or an audio file in, text plus optional
word timestamps out. `faster-whisper` works on Windows CPU (int8) and on NVIDIA GPUs (CUDA).

Configuration (environment variables):
  WHISPER_MODEL         model name or local path (default: small)
  WHISPER_DEVICE        auto | cpu | cuda (default: auto)
  WHISPER_COMPUTE_TYPE  auto | int8 | int8_float16 | float16 | float32 (default: auto)
  WHISPER_MODEL_DIR     where downloaded models are kept (default: ~/.cache/murmur-whisper)
  WHISPER_BEAM_SIZE     beam size (default: 5; use 1-2 for lower latency on CPU)
  WHISPER_VAD_FILTER    "1" to enable Silero VAD filtering (default: off)
  WHISPER_CPU_THREADS   CPU threads for CTranslate2 (default: 0 = library default)
"""

from __future__ import annotations

import gc
import os
import sys
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np

RATE = 16000
MODEL_NAME = os.environ.get("WHISPER_MODEL", "small").strip() or "small"
DEVICE = os.environ.get("WHISPER_DEVICE", "auto").strip() or "auto"
COMPUTE_TYPE = os.environ.get("WHISPER_COMPUTE_TYPE", "auto").strip() or "auto"
MODEL_DIR = Path(
    os.environ.get("WHISPER_MODEL_DIR", str(Path.home() / ".cache" / "murmur-whisper"))
).expanduser()
BEAM_SIZE = max(1, int(os.environ.get("WHISPER_BEAM_SIZE", "5")))
VAD_FILTER = os.environ.get("WHISPER_VAD_FILTER", "0").strip().lower() in ("1", "true", "yes")
CPU_THREADS = max(0, int(os.environ.get("WHISPER_CPU_THREADS", "0")))


def model_label() -> str:
    """What the API reports as the model that produced a transcript."""
    return f"faster-whisper:{MODEL_NAME}"


def model_is_cached() -> bool:
    """Whether the configured model is already on disk (so no Hugging Face download is needed).

    Mirrors the upstream `has_local_model()` idea: a cloud failure only falls back to local
    recognition when a local model has actually been downloaded before.
    """
    name = MODEL_NAME
    direct = Path(name).expanduser()
    if direct.is_dir() and (direct / "model.bin").exists():
        return True
    root = MODEL_DIR
    if not root.is_dir():
        return False
    if (root / "model.bin").exists():
        return True
    short = name.split("/")[-1]
    for folder in root.glob("models--*"):
        if short.lower() not in folder.name.lower():
            continue
        for snap in folder.glob("snapshots/*"):
            if (snap / "model.bin").exists():
                return True
    return False


def _to_simplified(text: str) -> str:
    """Whisper sometimes picks Traditional Chinese for Mandarin audio; normalize to Simplified."""
    if not text:
        return text
    try:
        import zhconv

        return zhconv.convert(text, "zh-cn")
    except Exception:
        return text


_ADDED_DLL_DIRS: list[str] = []


def _add_cuda_dll_dirs() -> None:
    """Make CUDA libraries from pip wheels (nvidia-cublas-cu12, nvidia-cudnn-cu12…) findable on Windows."""
    if os.name != "nt" or _ADDED_DLL_DIRS:
        return
    candidates: list[str] = []
    try:
        import nvidia  # namespace package created by the nvidia-* wheels

        for pkg in Path(nvidia.__path__[0]).iterdir():
            for sub in ("bin", "lib"):
                cand = pkg / sub
                if cand.is_dir():
                    candidates.append(str(cand))
    except Exception:
        pass
    cuda_path = os.environ.get("CUDA_PATH")
    if cuda_path:
        bin_dir = Path(cuda_path) / "bin"
        if bin_dir.is_dir():
            candidates.append(str(bin_dir))
    for cand in candidates:
        try:
            os.add_dll_directory(cand)
            _ADDED_DLL_DIRS.append(cand)
        except OSError:
            pass


def cuda_usable() -> bool:
    """True only when CTranslate2 sees a CUDA GPU *and* the cuBLAS runtime DLL can actually be loaded.

    A machine can have an NVIDIA GPU and driver (so `get_cuda_device_count() > 0`) without cuBLAS
    installed; the model then loads but the first encode fails. Checking up front keeps the default
    `device=auto` on CPU instead of failing every request.
    """
    try:
        import ctranslate2

        if ctranslate2.get_cuda_device_count() < 1:
            return False
    except Exception:
        return False
    if os.name == "nt":
        _add_cuda_dll_dirs()
        import ctypes

        for dll in ("cublas64_12.dll", "cublas64_11.dll", "cublas64_13.dll"):
            try:
                ctypes.WinDLL(dll)
                return True
            except OSError:
                continue
        return False
    return sys.platform.startswith("linux")


def resolve_device(device: str | None = None) -> tuple[str, str]:
    """(device, compute_type) actually used, resolving `auto`/`default`."""
    dev = (device or DEVICE).strip().lower()
    ct = (COMPUTE_TYPE or "auto").strip().lower()
    if dev in ("", "auto"):
        dev = "cuda" if cuda_usable() else "cpu"
    if ct in ("", "auto", "default"):
        ct = "float16" if dev == "cuda" else "int8"
    return dev, ct


def decode_audio_16k_mono(path: str | Path) -> np.ndarray:
    """Decode any audio file to 16 kHz mono float32 in [-1, 1] using PyAV (no ffmpeg.exe needed).

    faster-whisper's own `decode_audio` passes a keyword that PyAV 19 no longer accepts
    (`metadata_errors`), so the Windows port decodes to samples first and hands those to the model.
    """
    import av

    chunks: list[np.ndarray] = []
    with av.open(str(path)) as container:
        if not container.streams.audio:
            raise RuntimeError("no audio stream")
        stream = container.streams.audio[0]
        resampler = av.AudioResampler(format="s16", layout="mono", rate=RATE)
        for frame in container.decode(stream):
            for out in resampler.resample(frame):
                chunks.append(out.to_ndarray().reshape(-1))
        for out in resampler.resample(None):
            chunks.append(out.to_ndarray().reshape(-1))
    if not chunks:
        return np.zeros(0, dtype=np.float32)
    pcm = np.concatenate(chunks).astype(np.int16, copy=False)
    return pcm.astype(np.float32) / 32768.0


@dataclass
class LocalAsrResult:
    text: str
    words: list[dict[str, Any]]
    language: str | None = None


class WhisperRuntime:
    """Lazily loaded faster-whisper model. One instance is shared by the server's ASR thread."""

    def __init__(
        self,
        model_name: str | None = None,
        *,
        device: str | None = None,
        compute_type: str | None = None,
        model_dir: Path | None = None,
        beam_size: int | None = None,
    ) -> None:
        self.model_name = model_name or MODEL_NAME
        self.device = device or DEVICE
        self.compute_type = compute_type or COMPUTE_TYPE
        self.model_dir = Path(model_dir or MODEL_DIR).expanduser()
        self.beam_size = beam_size or BEAM_SIZE
        self.load_ms = 0.0
        self._model: Any = None
        self._lock = threading.Lock()

    @property
    def loaded(self) -> bool:
        return self._model is not None

    def load(self) -> Any:
        """Load the model now (blocking) and return it. Subsequent calls reuse it."""
        with self._lock:
            return self._ensure_loaded()

    def _ensure_loaded(self) -> Any:
        if self._model is not None:
            return self._model
        from faster_whisper import WhisperModel  # imported lazily: the model is heavy

        os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
        self.model_dir.mkdir(parents=True, exist_ok=True)
        device, compute_type = resolve_device(self.device)
        self.device, self.compute_type = device, compute_type
        t0 = time.perf_counter()
        kwargs: dict[str, Any] = {
            "device": device,
            "compute_type": compute_type,
            "download_root": str(self.model_dir),
        }
        if CPU_THREADS:
            kwargs["cpu_threads"] = CPU_THREADS
        self._model = WhisperModel(self.model_name, **kwargs)
        self.load_ms = round((time.perf_counter() - t0) * 1000, 1)
        return self._model

    def _transcribe_once(self, model: Any, samples: Any, lang: str | None, timestamps: bool, initial_prompt: str | None):
        segments, info = model.transcribe(
            samples,
            language=lang,
            task="transcribe",
            beam_size=self.beam_size,
            best_of=self.beam_size,
            temperature=0.0,
            condition_on_previous_text=False,
            word_timestamps=timestamps,
            vad_filter=VAD_FILTER,
            initial_prompt=initial_prompt,
        )
        texts: list[str] = []
        words: list[dict[str, Any]] = []
        for segment in segments:  # generation happens here
            texts.append(segment.text)
            if timestamps and segment.words:
                for w in segment.words:
                    words.append(
                        {
                            "t0": round(float(w.start), 3),
                            "t1": round(float(w.end), 3),
                            "w": _to_simplified(w.word),
                        }
                    )
        detected = getattr(info, "language", None) or lang
        return LocalAsrResult(text=_to_simplified("".join(texts).strip()), words=words, language=detected)

    def unload(self) -> None:
        with self._lock:
            self._model = None
        gc.collect()

    def transcribe(
        self,
        audio: str | Path | np.ndarray,
        language: str | None = None,
        *,
        timestamps: bool = True,
        initial_prompt: str | None = None,
    ) -> LocalAsrResult:
        """Transcribe a file path or 16 kHz mono float32 samples in [-1, 1]."""
        with self._lock:
            model = self._ensure_loaded()
            if isinstance(audio, np.ndarray):
                samples: Any = np.ascontiguousarray(audio, dtype=np.float32)
            else:
                samples = decode_audio_16k_mono(audio)
            lang = language if language and language not in ("auto", "unknown", "detect") else None
            try:
                return self._transcribe_once(model, samples, lang, timestamps, initial_prompt)
            except Exception as exc:
                # CUDA runtime mismatch (often a missing cuDNN/cuBLAS DLL): fall back to CPU once.
                msg = str(exc).lower()
                if self.device != "cpu" and any(k in msg for k in ("cublas", "cudnn", "cuda", "dll")):
                    print(f"[asr-local] {self.device} failed ({str(exc)[:120]}); falling back to CPU", flush=True)
                    self.device, self.compute_type = "cpu", "int8"
                    self._model = None
                    gc.collect()
                    model = self._ensure_loaded()
                    return self._transcribe_once(model, samples, lang, timestamps, initial_prompt)
                raise

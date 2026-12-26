"""Tests for the Windows-specific parts: faster-whisper helpers, PyAV decoding, zhconv, model cache."""
import io
import wave

import numpy as np

import asr_local


def _wav_bytes(samples: np.ndarray, rate: int, channels: int = 1) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(channels)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(samples.astype("<i2").tobytes())
    return buf.getvalue()


def test_decode_audio_resamples_stereo_48k_to_16k_mono(tmp_path):
    rate = 48000
    t = np.arange(rate) / rate  # one second
    mono = (np.sin(2 * np.pi * 440 * t) * 12000).astype(np.int16)
    stereo = np.stack([mono, mono], axis=1).reshape(-1)  # interleaved L/R
    path = tmp_path / "stereo-48k.wav"
    path.write_bytes(_wav_bytes(stereo, rate, channels=2))

    decoded = asr_local.decode_audio_16k_mono(path)
    assert decoded.dtype == np.float32
    assert abs(decoded.size - 16000) <= 8
    assert float(np.max(np.abs(decoded))) > 0.1


def test_model_is_cached_looks_for_snapshot_or_direct_model(tmp_path, monkeypatch):
    monkeypatch.setattr(asr_local, "MODEL_DIR", tmp_path)
    monkeypatch.setattr(asr_local, "MODEL_NAME", "small")
    assert asr_local.model_is_cached() is False

    snap = tmp_path / "models--Systran--faster-whisper-small" / "snapshots" / "abc123"
    snap.mkdir(parents=True)
    (snap / "model.bin").write_bytes(b"weights")
    assert asr_local.model_is_cached() is True

    direct = tmp_path / "local-model"
    direct.mkdir()
    (direct / "model.bin").write_bytes(b"weights")
    monkeypatch.setattr(asr_local, "MODEL_NAME", str(direct))
    assert asr_local.model_is_cached() is True


def test_traditional_chinese_is_normalized_to_simplified():
    assert asr_local._to_simplified("明天上午10點在三樓會議室開會。Please review this PR") == (
        "明天上午10点在三楼会议室开会。Please review this PR"
    )
    assert asr_local._to_simplified("") == ""

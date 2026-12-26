import sys
from pathlib import Path

import os

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

IS_WINDOWS = os.name == "nt"

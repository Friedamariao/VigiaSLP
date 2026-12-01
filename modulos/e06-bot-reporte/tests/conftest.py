"""Configuración de ruta base para la suite de pruebas pytest de E06."""

import sys
from pathlib import Path

ROOT_E06 = Path(__file__).resolve().parent.parent
if str(ROOT_E06) not in sys.path:
    sys.path.insert(0, str(ROOT_E06))

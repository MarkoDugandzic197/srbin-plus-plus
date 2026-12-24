"""Преводилац Србин++ → C++ (Arduino са STM32duino, или STM32CubeIDE).

Ради у обичном Python-у (3.8+) и у MicroPython-у, који апликација носи у себи.
Због MicroPython-а се у овој фасцикли не користе: dataclass, re, *x у листама,
str.lower() за ћирилицу, ни ослањање на редослед кључева у речнику.
"""
from .prevod import prevedi

__all__ = ['prevedi']

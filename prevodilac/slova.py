"""Азбука и пресловљавање имена у C++. Мора да одговара jezik/slova.js (проверава тест)."""

AZBUKA = 'абвгдђежзијклљмнњопрстћуфхцчџш'
_VELIKA = 'АБВГДЂЕЖЗИЈКЛЉМНЊОПРСТЋУФХЦЧЏШ'
_U_CPP = 'a b v g d dx e zx z i j k l lx m n nx o p r s t cy u f h c cx dy sx'.split(' ')

_MALO = {}
_CPP = {}
for _i in range(30):
    _MALO[_VELIKA[_i]] = AZBUKA[_i]
    _CPP[AZBUKA[_i]] = _U_CPP[_i]
# Остала ћирилична слова (руска, македонска…) нису у језику, али порука о њима мора да ради.
for _i in range(0x410, 0x430):
    _MALO.setdefault(chr(_i), chr(_i + 32))
for _i in range(0x400, 0x410):
    _MALO.setdefault(chr(_i), chr(_i + 80))

ZAUZETO = set(('alignas alignof and asm auto bool break case catch char class concept const '
    'constexpr continue default delete do double else enum explicit export extern false final float for friend '
    'goto if inline int long mutable namespace new noexcept not nullptr operator or override private protected '
    'public register requires return short signed sizeof static struct switch template this throw true try '
    'typedef typeid typename union unsigned using virtual void volatile while xor main std srb').split(' '))


def malo(s):
    """Мала слова. str.lower() у MicroPython-у не зна за ћирилицу."""
    izlaz = []
    for z in s:
        izlaz.append(_MALO.get(z) or z.lower())
    return ''.join(izlaz)


def je_cirilica(z):
    return 0x400 <= ord(z) <= 0x52F


def je_latinica(z):
    k = ord(z)
    return 65 <= k <= 90 or 97 <= k <= 122 or (0xC0 <= k <= 0x24F and k != 0xD7 and k != 0xF7)


def je_slovo(z):
    return z == '_' or je_latinica(z) or je_cirilica(z)


def je_cifra(z):
    return '0' <= z <= '9'


def pismo(rec):
    cir = lat = False
    for z in rec:
        if je_cirilica(z):
            cir = True
        elif je_latinica(z):
            lat = True
    return 'mesano' if cir and lat else 'cirilica' if cir else 'latinica' if lat else 'bez'


def strano_slovo(rec):
    for z in malo(rec):
        if je_cirilica(z) and z not in AZBUKA:
            return z
    return None


def u_cpp_ime(ime):
    """Ћирилично име → име у C++. Мала и велика слова се не разликују."""
    izlaz = ''.join([_CPP.get(z, z) for z in malo(ime)])
    return izlaz + '_' if izlaz in ZAUZETO else izlaz

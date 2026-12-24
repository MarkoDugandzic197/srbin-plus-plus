"""Преводилац из командне линије: python -m prevodilac игра.txt --cilj arduino -o van"""
import argparse
import os
import sys

from . import prevedi

KOREN = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')


def citaj(putanja):
    with open(putanja, encoding='utf-8-sig') as f:
        return f.read().replace('\r\n', '\n')


def tekstovi(fascikla):
    return {f[:-4]: citaj(os.path.join(fascikla, f)) for f in sorted(os.listdir(fascikla)) if f.endswith('.txt')}


def moduli_uz(program):
    """Уграђени модули и модули који стоје у истој фасцикли са програмом."""
    svi = {}
    fascikla = os.path.dirname(os.path.abspath(program))
    for f in sorted(os.listdir(fascikla)):
        if f.endswith('.txt') and f != os.path.basename(program):
            tekst = citaj(os.path.join(fascikla, f))
            if 'модул' in tekst.lower():
                svi[f[:-4].lower()] = tekst
    svi.update(tekstovi(os.path.join(KOREN, 'moduli')))
    return svi


def raspored(rez, cilj):
    """Путања → текст, онако како датотеке стоје у скици или у CubeIDE пројекту."""
    sve = [(d['ime'], d['tekst']) for d in rez['datoteke']] + [(i, citaj(os.path.join(KOREN, 'biblioteka', i))) for i in rez['biblioteka']]
    if cilj == 'arduino':
        return dict(sve)
    return {('Core/Src/' if i.endswith('.cpp') else 'Core/Inc/' if i.endswith('.hpp') else '') + i: t for i, t in sve}


def main():
    p = argparse.ArgumentParser(prog='prevodilac', description='Преводи програм на језику Србин++ у C++ за NUCLEO-H533RE.')
    p.add_argument('program', help='датотека са програмом, на пример igra.txt')
    p.add_argument('--cilj', choices=('arduino', 'cube'), default='arduino', help='arduino: Arduino IDE и STM32duino; cube: STM32CubeIDE')
    p.add_argument('-o', '--izlaz', default='.', help='у којој фасцикли се прави фасцикла са преводом')
    p.add_argument('--prikazi', action='store_true', help='само испиши C++ код главне датотеке')
    a = p.parse_args()
    rez = prevedi(citaj(a.program), 'arduino' if a.cilj == 'arduino' else 'kocka', moduli_uz(a.program))
    for g in rez['greske']:
        print('%s:%d:%d: грешка: %s' % (g['modul'] + '.txt' if g['modul'] else a.program, g['red'], g['kolona'], g['poruka']), file=sys.stderr)
    if not rez['uredu']:
        return 1
    if a.prikazi:
        print([d['tekst'] for d in rez['datoteke'] if d['ime'] == rez['glavna']][0], end='')
        return 0
    for ime, tekst in raspored(rez, a.cilj).items():
        putanja = os.path.join(a.izlaz, rez['fascikla'], ime)
        os.makedirs(os.path.dirname(putanja), exist_ok=True)
        with open(putanja, 'w', encoding='utf-8') as f:
            f.write(tekst)
    print('Преведено: %s' % os.path.join(a.izlaz, rez['fascikla']))
    return 0


if __name__ == '__main__':
    sys.exit(main())

"""Цела датотека: модули, склапање C++ кода и порука о грешкама."""
from .ciljevi import za_arduino, za_kocku, je_rucka
from .deklaracije import Deklaracije
from .izrazi import Izrazi, u_float
from .lekser import Greska
from .naredbe import Naredbe, uvuci, prebroj
from .parser import Parser
from .slova import u_cpp_ime, je_slovo, je_cifra
from .tipovi import Opseg, novi_simbol


class Datoteka(Izrazi, Naredbe, Deklaracije):
    """Преводи један програм или модул."""
    def __init__(self, tekst, ime, sve, definisano=()):
        self.tekst = tekst
        self.ime = ime
        self.sve = sve                      # заједнички списак модула: Prevod
        self.moduli_izvori = sve.izvori
        p = Parser(tekst, definisano, sve.ukljuci)
        self.parser = p
        self.greske = p.greske
        self.stablo = p.stablo
        self.zaglavlja = p.zaglavlja
        self.poceci = [0]
        for i in range(len(p.l.z)):
            if p.l.z[i] == '\n':
                self.poceci.append(i + 1)
        self.cpp_imena = set()
        self.zauzeta = set()
        for t in p.tokeni:
            if t.vrsta == 'ime':
                self.zauzeta.add(u_cpp_ime(t.vrednost))
            elif t.vrsta == 'cpp':
                self.zauzeta.add(t.vrednost)
                self.cpp_imena.add(t.vrednost)
            elif t.vrsta == 'sirovo':
                self.latinicna(t.vrednost)
        self.rasporedi_komentare(p)
        # стање превођења
        self.operatori = []
        self.najave, self.pred, self.odlozeno = {}, [], []
        self.klase, self.najavljeni, self.prekidi, self.upotreba = [], [], [], []
        self.nivo, self.vraca, self.klasa, self.staticka, self.metoda = 0, None, None, False, None
        self.parametri, self.oznake, self.petlje, self.sukob = [], {}, [], set()
        self.u_interfejsu = self.spoljni = False
        self.mesto = 0
        self.vrsta_pre = None
        self.hpp = []
        self.cpp = []
        self.koristi = []
        self.pocetni_blok = False

    def isecak(self, c):
        return ' '.join(self.parser.l.isecak(c.od, c.do).split())

    def latinicna(self, kod):
        r = ''
        for z in kod + ' ':
            if je_slovo(z) or (r and je_cifra(z)):
                r += z
            elif r:
                self.cpp_imena.add(r)
                self.zauzeta.add(r)
                r = ''

    def rasporedi_komentare(self, p):
        """Коментар иде испред наредне речи, осим ако у његовом реду већ има кода: тада остаје иза."""
        self.kom_pre, self.kom_iza, self.kom_gotovi = {}, {}, set()
        i, t = 0, p.tokeni
        for k in p.komentari:
            while i < len(t) - 1 and t[i].od < k[0]:
                i += 1
            red = self.red(k[0])
            if i > 0 and self.red(max(t[i - 1].do - 1, 0)) == red and '\n' not in k[2]:
                self.kom_iza[red] = k
            self.kom_pre.setdefault(t[i].od, []).append(k)

    # ---- модули ----

    def ucitan_modul(self, ime):
        return self.sve.gotovi.get(ime)

    def ukljuci_module(self, lista):
        for n in lista:
            if n.ime == 'систем':
                continue
            try:
                m = self.sve.modul(n.ime)
                if m is None:
                    self.greska(n, 'Модул „%s“ не постоји. Ако је твој, отвори га у другој картици под именом %s.txt.' % (n.pisano, n.pisano))
                if m == 'u toku':
                    self.greska(n, 'Модули се међусобно укључују укруг.')
            except Greska as g:
                self.zabelezi_gresku(g)
                continue
            if m not in self.koristi:
                self.koristi.append(m)
                self.uvezi(m)

    def uvezi(self, m):
        """Имена модула постају видљива, испод имена саме датотеке."""
        o = Opseg('modul', self.osnova)
        o.imena = m.opseg_int.imena
        self.osnova = o
        self.opseg.spolja = o
        s = novi_simbol('modul', m.stablo.naziv)
        s.modul = m
        self.imena_modula.imena[s.ime] = s
        self.operatori += [x for x in m.svoji_operatori if x not in self.operatori]

    # ---- превођење ----

    def prevedi(self):
        s = self.stablo
        if s is None:
            return self
        self.imena_modula = Opseg('modul')
        self.osnova = self.imena_modula
        self.opseg = Opseg('datoteka', self.osnova)
        self.opseg_int = self.opseg
        sistem = self.sve.modul('систем') if self.ime != 'систем' else None
        if sistem is not None and sistem != 'u toku':
            self.uvezi(sistem)
        self.ns = 'program' if s.v == 'program' else 'srb' if s.spoljni else u_cpp_ime(s.naziv.ime)
        uvod = self.pre(s.od)
        if s.v == 'program':
            self.program(s, uvod)
        else:
            self.modul(s, uvod)
        self.proveri_tela()
        self.greske.sort(key=lambda g: g.od)
        self.svoji_operatori = [o for o in self.operatori if o.ns == self.ns]
        return self

    def ukljuci_zaglavlja(self):
        l = []
        for m in self.koristi:
            z = m.stablo.spoljni or m.fajl + '.hpp'
            if z not in l:
                l.append(z)
        if self.rucke() and not [z for z in l if z in ('srb_ploca.hpp', 'srb_osciloskop.hpp')]:
            l.append('srb_ploca.hpp')
        if not l:
            l.append('srb_osnova.hpp')
        for z in self.zaglavlja:
            if z not in l:
                l.append(z)
        return [('#include %s' % (z if z[:1] == '<' else '"%s"' % z), 0) for z in l]

    def rucke(self):
        """Ручке из CubeMX-а (huart2, hi2c1, …) које датотека користи, а не декларише сама."""
        return [i for i in sorted(self.cpp_imena) if je_rucka(i) and i not in self.opseg.imena]

    def spoljne_rucke(self):
        return [('extern %s %s;' % (je_rucka(i), i), 0) for i in self.rucke()]

    def program(self, s, uvod):
        self.fajl = u_cpp_ime(s.naziv.ime)
        if self.fajl == 'main':  # у STM32CubeIDE већ постоји main.c
            self.fajl = 'main_program'
        self.ukljuci_module(s.koristi)
        brojaci, van = set(), set()
        prebroj([s.telo, [d for d in s.dekl if d.v == 'potprogram']], brojaci, van, ())
        dekl = self.sve_deklaracije(s.dekl, van, brojaci)
        self.sukob = set()
        telo = []
        if s.telo is not None:
            self.nivo = 1
            telo = self.blok(s.telo)
            self.nivo = 0
        self.proveri_oznake()
        for m in self.sve.redosled:
            if m.pocetni_blok:
                telo.insert(0, ('%s::pocxetni_blok_();' % m.ns, 0))
        glava = uvod + self.ukljuci_zaglavlja()
        r = self.spoljne_rucke()
        if r:
            glava += [('', 0)] + r
        if self.prekidi and dekl and dekl[-1][0]:
            pass
        self.cpp = glava + [('', 0), ('namespace program {', 0), ('', 0)] + dekl + ([('', 0)] if dekl else []) + \
            [('extern "C" void srbin_glavni() {', s.telo.od if s.telo else 0)] + uvuci(telo) + [('}', s.do), ('', 0), ('}  // namespace program', 0)]

    def modul(self, s, uvod):
        self.fajl = self.ns
        self.spoljni = bool(s.spoljni)
        self.ukljuci_module(s.koristi)
        self.u_interfejsu = True
        l = self.sve_deklaracije(s.dekl)
        self.u_interfejsu = False
        zaglavlja = self.ukljuci_zaglavlja()
        # Споља се види само интерфејс.
        self.opseg_int = Opseg('datoteka')
        self.opseg_int.imena = dict(self.opseg.imena)
        if self.spoljni:
            for x in self.najavljeni:
                x.podr.ima_telo = True
            for t in self.klase:
                for x in t.clanovi.values():
                    if x.vrsta == 'metoda':
                        x.podr.ima_telo = True
            return
        r = self.spoljne_rucke()
        self.hpp = uvod + [('#pragma once', 0)] + zaglavlja + [('', 0)] + (r + [('', 0)] if r else []) + \
            [('namespace %s {' % self.ns, 0), ('', 0)] + l + [('', 0)]
        self.vrsta_pre = None
        pre = len(self.koristi)
        self.ukljuci_module(s.impl.koristi)
        van, brojaci = set(), set()
        prebroj([s.impl.telo, [d for d in s.impl.dekl if d.v == 'potprogram']], brojaci, van, ())
        impl = self.sve_deklaracije(s.impl.dekl, van, brojaci)
        self.sukob = set()
        if s.impl.telo is not None:
            self.pocetni_blok = True
            self.nivo = 1
            telo = self.blok(s.impl.telo)
            self.nivo = 0
            self.proveri_oznake()
            impl += [('', 0), ('void pocxetni_blok_() {', s.impl.telo.od)] + uvuci(telo) + [('}', s.do)]
            self.hpp.append(('void pocxetni_blok_();', 0))
        self.hpp += [('', 0), ('}  // namespace %s' % self.ns, 0)]
        dodatna = [('#include "%s"' % (m.stablo.spoljni or m.fajl + '.hpp'), 0) for m in self.koristi[pre:]]
        self.cpp = [('#include "%s.hpp"' % self.fajl, 0)] + dodatna + [('', 0), ('namespace %s {' % self.ns, 0), ('', 0)] + \
            self.odlozeno + ([('', 0)] if self.odlozeno else []) + impl + [('', 0), ('}  // namespace %s' % self.ns, 0)]

    def zavrsi(self, redovi):
        """Коначан текст и, за сваки ред C++ кода, ред програма од кога је настао."""
        tekst, mapa = [], []
        prazan = True
        for t, od in redovi:
            for r in t.split('\n'):
                if '\x04' in r:
                    delovi = r.split('\x04')
                    for i in range(1, len(delovi), 2):
                        simboli = self.upotreba[int(delovi[i])]
                        delovi[i] = '[[maybe_unused]] ' if [x for x in simboli if not x.koriscen] else ''
                    r = ''.join(delovi)
                r = u_float(r).rstrip()
                if not r and prazan:
                    continue
                prazan = not r
                tekst.append(r)
                mapa.append(self.red(od) + 1 if od else 0)
        return '\n'.join(tekst) + '\n', mapa


class Prevod:
    """Један позив преводиоца: програм и сви модули које користи."""
    trajni = {}   # уграђени модули се не мењају, па се преводе само једном

    def __init__(self, izvori, ugradjeni=(), datoteke=None):
        self.izvori = izvori
        self.ugradjeni = ugradjeni
        self.datoteke = datoteke or {}
        self.gotovi = {}
        self.u_toku = set()
        self.redosled = []

    def ukljuci(self, ime):
        return self.datoteke.get(ime)

    def modul(self, ime):
        if ime in self.gotovi:
            return self.gotovi[ime]
        if ime in self.u_toku:
            return 'u toku'
        if ime not in self.izvori:
            return None
        kljuc = (ime, len(self.izvori[ime])) if ime in self.ugradjeni else None
        m = Prevod.trajni.get(kljuc) if kljuc else None
        if m is None:
            self.u_toku.add(ime)
            m = Datoteka(self.izvori[ime], ime, self)
            if m.stablo is not None and m.stablo.v != 'modul':
                self.u_toku.remove(ime)
                return None
            m.prevedi()
            self.u_toku.remove(ime)
            if m.stablo is None:
                m.opseg_int, m.svoji_operatori = Opseg('datoteka'), []
            if kljuc:
                Prevod.trajni[kljuc] = m
        self.gotovi[ime] = m
        self.redosled.append(m)
        return m


def opis_greske(d, g, modul=None):
    red = d.red(min(g.od, max(d.parser.l.n - 1, 0)))
    return {'od': g.od, 'do': g.do, 'red': red + 1, 'kolona': g.od - d.poceci[red] + 1, 'poruka': g.poruka, 'modul': modul}


def prevedi(tekst, cilj='arduino', moduli=None, ugradjeni=('систем', 'плоча', 'осцилоскоп'), datoteke=None):
    """Преводи програм или модул.

    cilj: 'arduino' (Arduino IDE и STM32duino) или 'kocka' (STM32CubeIDE).
    moduli: име модула → његов текст, и уграђени и твоји.
    Враћа речник: uredu, greske, naziv, fascikla, glavna (име главне датотеке), datoteke (ime, tekst, mapa, vrsta)
    и biblioteka (имена датотека из фасцикле biblioteka које треба додати).
    """
    p = Prevod(moduli or {}, ugradjeni, datoteke)
    d = None
    try:
        d = Datoteka(tekst, None, p, ('АРДУИНО',) if cilj == 'arduino' else ('КОЦКА',))
        d.prevedi()
    except RuntimeError:  # предубока рекурзија
        return {'uredu': False, 'naziv': None, 'glavna': None, 'datoteke': [],
                'greske': [{'od': 0, 'do': 1, 'red': 1, 'kolona': 1, 'poruka': 'Програм има превише угнежђених наредби или заграда.', 'modul': None}]}
    greske = [opis_greske(d, g) for g in d.greske]
    for m in p.redosled:
        greske += [opis_greske(m, g, m.ime) for g in m.greske]
    rez = {'uredu': not greske, 'greske': greske, 'naziv': None, 'glavna': None, 'datoteke': [], 'biblioteka': []}
    if d.stablo is not None:
        rez['naziv'] = d.stablo.naziv.pisano
    if greske:
        return rez
    return (za_arduino if cilj == 'arduino' else za_kocku)(d, p, rez)

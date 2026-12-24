"""Изрази: провера типова и превод у C++."""
from .lekser import Greska
from .reci import UGRADJENO
from .parser import Cvor
from .slova import u_cpp_ime, pismo, malo
from .tipovi import (Tip, pravi, isti, nasledjuje, PROSTI, CEO, PRIRODAN, CEO64, PRIRODAN64, REALAN, REALAN64, LOGICKI,
                     ZNAK, NISKA, TEKST, CPP, NISTA, PRAZNO, PRAZAN_SKUP, RED)

# Приоритети C++ оператора: већи број јаче веже.
P_IME, P_UNARNI, P_MNOZ, P_SAB, P_POM, P_POR, P_JED, P_IB, P_XB, P_ILIB, P_I, P_ILI = 16, 15, 13, 12, 11, 9, 8, 7, 6, 5, 4, 3

POREDJENJA = {'=': '==', '<>': '!=', '<': '<', '<=': '<=', '>': '>', '>=': '>='}
ARITMETIKA = {'+': P_SAB, '-': P_SAB, '*': P_MNOZ, '/': P_MNOZ, 'дел': P_MNOZ, 'ост': P_MNOZ}
OPERATOR_CPP = {'+': 'operator+', '-': 'operator-', '*': 'operator*', '/': 'operator/', '=': 'operator==', '<>': 'operator!=',
                '<': 'operator<', '<=': 'operator<=', '>': 'operator>', '>=': 'operator>=', 'ост': 'operator%',
                'помл': 'operator<<', 'помд': 'operator>>', 'и': 'operator&', 'или': 'operator|', 'ексили': 'operator^',
                'не': 'operator!', 'дел': 'op_del_'}

# Знаци који чекају да се сазна да ли је рачун у float или double.
SUFIKS, TIPR = '\x01', '\x02'


def u_float(k):
    return k.replace(SUFIKS, 'f').replace(TIPR, 'float')


def u_double(k):
    return k.replace(SUFIKS, '').replace(TIPR, 'double')


class Izr:
    """Преведен израз."""
    def __init__(self, kod, tip, prio=P_IME, **p):
        self.kod = kod
        self.tip = tip
        self.prio = prio
        self.lv = False         # сме да стоји лево од :=
        self.zasto = None       # ако не сме, зашто
        self.konst = None       # позната целобројна вредност
        self.stalno = False     # вредност је позната при превођењу
        self.prost = False      # понављање израза ништа не мења и не кошта
        self.pok = None         # израз је садржај показивача са овим кодом
        self.pak = False        # поље пакованог слога
        self.elementi = None    # скуп у загради [ ]
        self.lit = None         # текст у наводницима
        self.svojstvo = None
        self.samo_pise = False
        self.broj = False       # број написан цифрама
        self.znak_op = None
        for k in p:
            setattr(self, k, p[k])


def u_zagradi(x, prio):
    return x.kod if x.prio >= prio else '(%s)' % x.kod


def navodnici(s, znak='"'):
    izlaz = []
    for z in s:
        k = ord(z)
        if z == znak or z == '\\':
            izlaz.append('\\' + z)
        elif z == '\n':
            izlaz.append('\\n')
        elif z == '\r':
            izlaz.append('\\r')
        elif z == '\t':
            izlaz.append('\\t')
        elif k < 32 or 127 <= k < 160:
            izlaz.append('\\' + ('000' + ('%o' % k))[-3:])
        elif 0xD800 <= k <= 0xDFFF or k in (0x2028, 0x2029, 0xFEFF):
            izlaz.append('\\x%X" u"' % k if znak == '"' else '\\x%X' % k)
        else:
            izlaz.append(z)
    return ''.join(izlaz)


def opis(t):
    """Име типа за поруке."""
    if t.ime:
        return t.ime
    if t.v == 'niz':
        return 'низ од ' + opis(t.nad)
    if t.v == 'otvoren':
        return 'низ од ' + opis(t.nad)
    if t.v == 'pok':
        return '^' + opis(t.nad)
    if t.v == 'ceo' and t.min is not None and t.max is not None:
        return '%d..%d' % (t.min, t.max)
    return {'skup': 'скуп', 'slog': 'слог', 'klasa': 'класа', 'nabrajanje': 'набрајање', 'potprogram': 'потпрограм',
            'ceo': 'опсег'}.get(t.v, t.v)


def moze_minus(x):
    if x.konst is not None:
        return x.konst < 0
    return x.tip.min is None or x.tip.min < 0


class Izrazi:
    # ---- поруке ----

    def greska(self, c, poruka):
        raise Greska(c.od, max(c.do, c.od + 1), poruka)

    def zabelezi(self, c, poruka):
        for g in self.greske:
            if g.od == c.od:
                return
        self.greske.append(Greska(c.od, max(c.do, c.od + 1), poruka))

    # ---- имена ----

    def nadji(self, ime):
        o = self.opseg
        while o is not None:
            if o.klasa is not None:
                s = self.clan_klase(o.klasa, ime)
            else:
                s = o.imena.get(ime)
            if s is not None:
                return s, o
            o = o.spolja
        return None, None

    def clan_klase(self, t, ime):
        t = pravi(t)
        while t is not None:
            s = t.clanovi.get(ime)
            if s is not None:
                return s
            t = pravi(t.osnova) if t.osnova else None
        return None

    def kval(self, s):
        s.koriscen = True
        return s.cpp if s.ns is None or s.ns == self.ns else s.ns + '::' + s.cpp

    def nepoznato(self, n):
        for ime in self.moduli_izvori:
            m = self.ucitan_modul(ime)
            if m is not None and n.ime in m.opseg.imena:
                self.greska(n, '„%s“ је у модулу „%s“. Додај га: користи %s;' % (n.pisano, m.pisano, m.pisano))
        self.greska(n, 'Реч „%s“ нигде није декларисана.' % n.pisano)

    def cpp_tip(self, t):
        if t.ispar:
            return 'volatile ' + self.cpp_tip(t.isti_kao)
        if t.cpp:
            return t.cpp if t.ns is None or (t.ns == self.ns and t.cpp not in self.sukob) else t.ns + '::' + t.cpp
        v = t.v
        if v == 'niska':
            return 'srb::niska' if t.duzina == 255 else 'srb::tniska<%s>' % self.gran(t, 'max')
        if v == 'pok':
            return 'void*' if t.nad is None else self.cpp_tip(t.nad) + '*'
        if v == 'niz':
            return 'srb::niz<%s, %s, %s>' % (self.cpp_tip(t.nad), self.gran(t, 'min'), self.gran(t, 'max'))
        if v == 'skup':
            return 'srb::skup<%s, %s>' % (self.gran(t, 'min'), self.gran(t, 'max'))
        if v == 'otvoren':
            el = self.cpp_tip(t.nad)
            if t.samo_cita and pravi(t.nad).v != 'klasa':
                el = el + ' const' if el.endswith('*') else 'const ' + el
            return 'srb::otvoren_niz<%s>' % el
        if v == 'nabrajanje' and t.isti_kao:
            return self.cpp_tip(t.isti_kao)
        return t.podloga or 'void'

    def gran(self, t, koja):
        """Граница типа како се пише у C++-у."""
        kod, v = getattr(t, koja + '_kod'), getattr(t, koja)
        osnova = pravi(t)
        if osnova.v == 'nabrajanje' and v is not None:
            for s in osnova.polja:
                if s.vrednost == v:
                    return self.kval(s)
        if kod is not None and (v is None or t.kod_ns == self.ns):
            return kod
        if v is None:
            return '0'
        return {-(1 << 31): 'INT32_MIN', (1 << 31) - 1: 'INT32_MAX', (1 << 32) - 1: 'UINT32_MAX',
                -(1 << 63): 'INT64_MIN', (1 << 63) - 1: 'INT64_MAX', (1 << 64) - 1: 'UINT64_MAX'}.get(v) or str(v)

    # ---- улаз ----

    def vrednost(self, e, cilj=None):
        """Израз који мора да има вредност."""
        x = self.izraz(e, cilj)
        if x.tip is PRAZNO:
            self.greska(e, 'Ово је процедура, а овде треба вредност.')
        return x

    def za_tip(self, e, cilj, viticaste=False):
        """Преводи израз и прилагођава га траженом типу. Враћа C++ код."""
        while e.v == 'zagrade':
            e = e.a
        return self.prilagodi(self.vrednost(e, cilj), cilj, e, viticaste)

    def uslov(self, e):
        while e.v == 'zagrade':
            e = e.a
        x = self.vrednost(e, LOGICKI)
        if pravi(x.tip).v not in ('logicki', 'cpp'):
            self.greska(e, 'Услов мора да буде логички, а ово је %s.%s' % (opis(x.tip), ' Додај поређење, на пример <> 0.' if x.tip.v == 'ceo' else ''))
        return u_float(x.kod)

    def izraz(self, e, cilj=None):
        return getattr(self, 'i_' + e.v)(e, cilj)

    # ---- просте вредности ----

    def i_broj(self, e, cilj):
        v = e.vrednost
        t = CEO if v <= CEO.max else PRIRODAN if v <= PRIRODAN.max else CEO64 if v <= CEO64.max else PRIRODAN64
        if v > PRIRODAN64.max:
            self.greska(e, 'Број је превелик.')
        kraj = {CEO: '', PRIRODAN: 'u', CEO64: 'LL', PRIRODAN64: 'ULL'}[t]
        if e.tekst[0] == '$':
            kod = '0x%X' % v
        elif e.tekst[0] == '%':
            kod = '0b' + e.tekst[1:].replace('_', '')
        else:
            kod = str(v)
        return Izr(kod + kraj, t, konst=v, stalno=True, prost=True, broj=True)

    def i_realan(self, e, cilj):
        return Izr(e.vrednost + SUFIKS, REALAN, stalno=True, prost=True)

    def i_niska(self, e, cilj):
        return Izr('u"%s"' % navodnici(e.vrednost), TEKST, stalno=True, prost=True, lit=e.vrednost)

    def i_logicki(self, e, cilj):
        return Izr('true' if e.vrednost else 'false', LOGICKI, konst=1 if e.vrednost else 0, stalno=True, prost=True)

    def i_nista(self, e, cilj):
        return Izr('nullptr', NISTA, stalno=True, prost=True)

    def i_zagrade(self, e, cilj):
        x = self.vrednost(e.a, cilj)
        if x.prio == P_IME:
            return x
        x.kod, x.prio, x.lv = '(%s)' % x.kod, P_IME, False
        return x

    def i_sebe(self, e, cilj):
        if self.klasa is None or self.staticka:
            self.greska(e, '„Себе“ постоји само у методи класе.')
        return Izr('*this', self.klasa, P_UNARNI, lv=True, pok='this', prost=True)

    def i_skup(self, e, cilj):
        el = []
        for c in e.elementi:
            if c.v == 'opseg':
                el.append((self.vrednost(c.a), self.vrednost(c.b), c))
            else:
                el.append((self.vrednost(c), None, c))
        stalno = not [1 for a, b, c in el if not a.stalno or (b and not b.stalno)]
        return Izr('', PRAZAN_SKUP, elementi=el, stalno=stalno)

    # ---- имена ----

    def i_ime(self, e, cilj):
        s, o = self.nadji(e.ime)
        if s is None:
            if e.cpp:
                self.cpp_imena.add(e.ime)
                return Izr(e.ime, CPP, lv=True, stalno=True, prost=True)
            if e.ime == 'резултат':
                return self.rezultat(e)
            if e.ime in UGRADJENO:
                return self.ugradjeno(e, e, [], cilj)
            self.nepoznato(e)
        x = self.simbol(s, o.pristup if o.vrsta == 'sa' else '', e, cilj, o.vrsta == 'klasa')
        if o.vrsta == 'sa' and s.vrsta == 'polje':
            x.lv, x.zasto = o.lv, o.zasto
        return x

    def cvor_imena(self, ime, c):
        r = malo(ime)
        return Cvor('ime', c.od, c.do, ime=ime if pismo(ime) == 'latinica' else r, pisano=ime, cpp=pismo(ime) == 'latinica')

    def rezultat(self, e):
        if self.vraca is None:
            self.greska(e, '„Резултат“ постоји само у функцији.')
        return Izr('rezultat', self.vraca, lv=True, prost=True)

    def simbol(self, s, pristup, e, cilj, iz_klase=False, objekat=None):
        """Вредност симбола. pristup је оно што стоји испред, нпр. „a.“ или „p->“."""
        v = s.vrsta
        if v in ('prom', 'param'):
            s.koriscen = True
            return Izr(self.kval(s), s.tip, lv=not s.nepromenljiv, prost=True,
                       zasto='„%s“ је конст параметар и не може да се мења.' % s.pisano if s.nepromenljiv else None)
        if v == 'konst':
            return Izr(self.kval(s), s.tip, konst=s.vrednost, stalno=True, prost=True, lit=s.lit if s.tip is TEKST else None,
                       zasto='„%s“ је константа и не може да се мења.' % s.pisano)
        if v == 'vrednost':
            return Izr(self.kval(s), s.tip, konst=s.vrednost, stalno=True, prost=True)
        if v == 'polje':
            self.proveri_pristup(s, e, objekat)
            if iz_klase and self.staticka:
                self.greska(e, 'Статичка метода нема објекат, па не може до поља „%s“.' % s.pisano)
            s.koriscen = True
            t = s.tip
            return Izr(pristup + s.cpp, t, lv=True, prost=True, pak=s.vlasnik is not None and s.vlasnik.pakovano)
        if v == 'svojstvo':
            self.proveri_pristup(s, e, objekat)
            if s.cita is None:
                return Izr(pristup + s.cpp + '()', s.tip, svojstvo=(s, pristup), samo_pise=True)
            return Izr(pristup + s.cpp + '()', s.tip, svojstvo=(s, pristup), zasto='Вредност својства „%s“ не може да се мења по деловима.' % s.pisano)
        if v == 'metoda':
            if iz_klase and self.staticka and 'статичка' not in s.podr.direktive:
                self.greska(e, 'Статичка метода нема објекат, па не може да позове „%s“.' % s.pisano)
            return self.pozovi(s, pristup, [], e, objekat)
        if v == 'potprogram':
            if cilj is not None and pravi(cilj).v == 'potprogram':
                return self.kao_vrednost(s, e)
            return self.pozovi(s, '', [], e)
        if v == 'modul':
            self.greska(e, '„%s“ је име модула. После њега иде тачка и име.' % s.pisano)
        self.greska(e, '„%s“ је тип, а овде треба вредност.' % s.pisano)

    def proveri_pristup(self, s, e, objekat):
        if s.vidljivost == 'јавно' or s.vlasnik is None:
            return
        if s.vidljivost == 'приватно':
            if self.klasa is None or pravi(self.klasa) is not pravi(s.vlasnik):
                self.greska(e, '„%s“ је приватно у класи „%s“.' % (s.pisano, s.vlasnik.ime))
        elif self.klasa is None or not nasledjuje(self.klasa, s.vlasnik):
            self.greska(e, '„%s“ је заштићено у класи „%s“.' % (s.pisano, s.vlasnik.ime))
        elif objekat is not None and not nasledjuje(objekat, self.klasa):
            self.greska(e, 'До заштићеног „%s“ се из класе „%s“ стиже само преко објеката те класе.' % (s.pisano, self.klasa.ime))

    def kao_vrednost(self, s, e):
        """Потпрограм као показивач на функцију."""
        if s.nivo > 0:
            self.greska(e, 'Потпрограм „%s“ је унутар другог, па не може да се преда као вредност. Изнеси га напоље.' % s.pisano)
        p = s.podr
        return Izr(self.kval(s), Tip('potprogram', None, param=p.param, vraca=p.vraca), stalno=True, prost=True)

    # ---- приступ деловима ----

    def ispred(self, x):
        """Код испред имена члана: „a.“ или „p->“."""
        if x.pok is not None:
            return x.pok + '->'
        return u_zagradi(x, P_IME) + '.'

    def i_clan(self, e, cilj):
        if e.a.v == 'ime':
            s, o = self.nadji(e.a.ime)
            if s is not None and s.vrsta == 'modul':
                c = s.modul.opseg.imena.get(e.clan.ime)
                if c is None:
                    self.greska(e.clan, 'Модул „%s“ нема „%s“.' % (s.pisano, e.clan.pisano))
                return self.simbol(c, '', e.clan, cilj)
            if s is not None and s.vrsta == 'tip':
                return self.clan_tipa(s, e, cilj)
        a = self.vrednost(e.a)
        t = pravi(a.tip)
        c = e.clan
        if t.v == 'cpp':
            return Izr(self.ispred(a) + (c.ime if c.cpp else u_cpp_ime(c.ime)), CPP, lv=True, prost=a.prost)
        if t.v == 'pok':
            self.greska(e.a, 'Ово је показивач. До поља се стиже са ^: %s^.%s' % (self.isecak(e.a), c.pisano))
        if t.v == 'slog':
            for p in t.polja:
                if p.ime == c.ime:
                    p.koriscen = True
                    tp = p.tip
                    if a.tip.ispar and not tp.ispar:
                        tp = self.isparljiv(tp)
                    return Izr(self.ispred(a) + p.cpp, tp, lv=a.lv, zasto=a.zasto, prost=a.prost, pak=a.pak or t.pakovano, stalno=a.stalno)
            self.greska(c, 'Слог „%s“ нема поље „%s“.' % (opis(t), c.pisano))
        if t.v == 'klasa':
            s = self.clan_klase(t, c.ime)
            if s is None:
                self.greska(c, 'Класа „%s“ нема „%s“.' % (opis(t), c.pisano))
            if s.vrsta == 'metoda' and not a.lv:
                self.greska(e.a, a.zasto or 'Метода може да се позове само над променљивом.')
            x = self.simbol(s, self.ispred(a), c, cilj, False, t)
            if s.vrsta == 'polje':
                x.lv, x.zasto, x.prost = a.lv, a.zasto, a.prost
            return x
        self.greska(c, 'Тип „%s“ нема поља, па ни „%s“.' % (opis(t), c.pisano))

    def clan_tipa(self, s, e, cilj):
        t, c = pravi(s.tip), e.clan
        if t.v == 'nabrajanje':
            for p in t.polja:
                if p.ime == c.ime:
                    return self.simbol(p, '', c, cilj)
        elif t.v == 'klasa':
            m = self.clan_klase(t, c.ime)
            if m is not None and m.vrsta == 'metoda':
                if 'статичка' in m.podr.direktive:
                    return self.pozovi(m, self.cpp_tip(t) + '::', [], c, t)
                self.greska(e, '„%s“ се зове над променљивом, на пример: х.%s' % (c.pisano, c.pisano))
        self.greska(c, '„%s“ нема „%s“.' % (s.pisano, c.pisano))

    def i_sadrzaj(self, e, cilj):
        a = self.vrednost(e.a)
        t = pravi(a.tip)
        kod = u_zagradi(a, P_IME)
        if t.v == 'cpp':
            return Izr('*' + u_zagradi(a, P_UNARNI), CPP, P_UNARNI, lv=True, pok=kod, prost=a.prost)
        if t.v != 'pok':
            self.greska(e, 'Знак ^ иде само уз показивач, а ово је %s.' % opis(a.tip))
        if t.nad is None:
            self.greska(e, 'Показивач без типа не може овако да се чита. Претвори га, на пример ПБајт(п)^.')
        return Izr('*' + u_zagradi(a, P_UNARNI), t.nad, P_UNARNI, lv=True, pok=kod, prost=a.prost)

    def i_indeks(self, e, cilj):
        a = self.vrednost(e.a)
        for i in e.indeksi:
            a = self.jedan_indeks(a, i, e)
        return a

    def jedan_indeks(self, a, i, e):
        t = pravi(a.tip)
        x = self.vrednost(i, t.indeks if t.v == 'niz' else CEO)
        kod = u_float(x.kod)
        if t.v == 'cpp':
            return Izr('%s[%s]' % (u_zagradi(a, P_IME), kod), CPP, lv=True, prost=a.prost and x.prost)
        if t.v == 'niz':
            kod = self.prilagodi(x, t.indeks, i, False, 'Место у низу')
            el = t.nad
        elif t.v in ('otvoren', 'niska', 'tekst', 'pok'):
            if pravi(x.tip).v not in ('ceo', 'cpp'):
                self.greska(i, 'Место мора да буде цео број, а ово је %s.' % opis(x.tip))
            if t.v == 'tekst':
                a = Izr('srb::niska(%s)' % a.kod, NISKA)
            if t.v in ('niska', 'tekst') and x.konst is not None and not 1 <= x.konst <= (t.duzina or 255):
                self.greska(i, 'Знакови у нисци се броје од 1.' if x.konst < 1 else 'Ниска нема толико знакова.')
            if t.v == 'pok' and t.nad is None:
                self.greska(e, 'Показивач без типа не може да се индексира.')
            el = ZNAK if t.v in ('niska', 'tekst') else t.nad
        else:
            self.greska(e, 'Угласте заграде иду уз низ или ниску, а ово је %s.' % opis(a.tip))
        if a.tip.ispar and not el.ispar:
            el = self.isparljiv(el)
        return Izr('%s[%s]' % (u_zagradi(a, P_IME), kod), el, lv=True if t.v == 'pok' else a.lv and not (t.v == 'otvoren' and t.samo_cita),
                   zasto=a.zasto or 'Низ је дат само за читање. Да би могао да се мења, параметар мора да буде „променљива“.',
                   prost=a.prost and x.prost, pak=a.pak, stalno=a.stalno and x.stalno)

    def i_adresa(self, e, cilj):
        c = e.a
        if c.v == 'ime':
            s, o = self.nadji(c.ime)
            if s is not None and s.vrsta == 'potprogram':
                return self.kao_vrednost(s, c)
        a = self.vrednost(c)
        if pravi(a.tip).v == 'cpp':
            return Izr('&' + u_zagradi(a, P_UNARNI), CPP, P_UNARNI, stalno=a.stalno, prost=a.prost)
        if not a.lv and not (a.zasto and not a.svojstvo):
            self.greska(e, 'Адресу има само променљива.')
        if a.pok is not None:
            return Izr(a.pok, Tip('pok', None, nad=a.tip), prost=a.prost)
        kod = '&' + u_zagradi(a, P_UNARNI)
        if not a.lv:
            kod = 'const_cast<%s*>(%s)' % (self.cpp_tip(a.tip), kod)
        return Izr(kod, Tip('pok', None, nad=a.tip), P_UNARNI, prost=a.prost, stalno=True)

    # ---- позиви ----

    def i_nasledjeno(self, e, cilj, arg=None):
        if self.klasa is None or self.klasa.osnova is None:
            self.greska(e, '„Наслеђено“ постоји само у методи класе која има основну класу.')
        ime = e.naziv.ime if e.naziv else self.metoda.ime
        s = self.clan_klase(self.klasa.osnova, ime)
        if s is None or s.vrsta != 'metoda':
            self.greska(e, 'Основна класа нема методу „%s“.' % (e.naziv.pisano if e.naziv else self.metoda.pisano))
        if 'апстрактна' in s.podr.direktive:
            self.greska(e, 'Метода „%s“ у основној класи је апстрактна, па нема шта да се позове.' % s.pisano)
        pristup = self.cpp_tip(pravi(s.vlasnik)) + '::'
        if e.naziv is None and arg is None:
            kod = ', '.join([p.cpp for p in self.parametri])
            for p in self.parametri:
                p.koriscen = True
            return Izr('%s%s(%s)' % (pristup, s.cpp, kod), s.podr.vraca or PRAZNO)
        return self.pozovi(s, pristup, arg or [], e, None)

    def i_poziv(self, e, cilj):
        c = e.a
        if c.v == 'nasledjeno':
            return self.i_nasledjeno(c, cilj, e.arg)
        if c.v == 'ime':
            s, o = self.nadji(c.ime)
            if s is None:
                if c.cpp:
                    self.cpp_imena.add(c.ime)
                    return self.cpp_poziv(c.ime, e.arg)
                if c.ime in PROSTI:
                    return self.pretvori(PROSTI[c.ime], e)
                if c.ime == 'резултат':
                    return self.preko_vrednosti(self.rezultat(c), e)
                if c.ime in UGRADJENO:
                    return self.ugradjeno(c, e, e.arg, cilj)
                self.nepoznato(c)
            if s.vrsta == 'tip':
                return self.pretvori(s.tip, e)
            pristup = o.pristup if o.vrsta == 'sa' else ''
            if s.vrsta == 'potprogram':
                return self.pozovi(s, '', e.arg, e)
            if s.vrsta == 'metoda':
                if o.vrsta == 'klasa' and self.staticka and 'статичка' not in s.podr.direktive:
                    self.greska(c, 'Статичка метода нема објекат, па не може да позове „%s“.' % s.pisano)
                return self.pozovi(s, pristup, e.arg, e)
            return self.preko_vrednosti(self.simbol(s, pristup, c, cilj, o.vrsta == 'klasa'), e)
        if c.v == 'clan':
            if c.a.v == 'ime':
                s, o = self.nadji(c.a.ime)
                if s is not None and s.vrsta == 'modul':
                    m = s.modul.opseg.imena.get(c.clan.ime)
                    if m is None:
                        self.greska(c.clan, 'Модул „%s“ нема „%s“.' % (s.pisano, c.clan.pisano))
                    if m.vrsta == 'tip':
                        return self.pretvori(m.tip, e)
                    if m.vrsta == 'potprogram':
                        return self.pozovi(m, '', e.arg, e)
                    return self.preko_vrednosti(self.simbol(m, '', c.clan, cilj), e)
                if s is not None and s.vrsta == 'tip' and pravi(s.tip).v == 'klasa':
                    m = self.clan_klase(s.tip, c.clan.ime)
                    if m is not None and m.vrsta == 'metoda' and 'статичка' in m.podr.direktive:
                        return self.pozovi(m, self.cpp_tip(pravi(s.tip)) + '::', e.arg, e, pravi(s.tip))
                    return self.clan_tipa(s, c, cilj)
            a = self.vrednost(c.a)
            t = pravi(a.tip)
            if t.v == 'cpp':
                return self.cpp_poziv(self.ispred(a) + (c.clan.ime if c.clan.cpp else u_cpp_ime(c.clan.ime)), e.arg)
            if t.v == 'klasa':
                m = self.clan_klase(t, c.clan.ime)
                if m is not None and m.vrsta == 'metoda':
                    if not a.lv:
                        self.greska(c.a, a.zasto or 'Метода може да се позове само над променљивом.')
                    return self.pozovi(m, self.ispred(a), e.arg, e, t)
        return self.preko_vrednosti(self.vrednost(c), e)

    def preko_vrednosti(self, x, e):
        """Позив преко показивача на функцију."""
        t = pravi(x.tip)
        if t.v == 'cpp':
            return self.cpp_poziv(u_zagradi(x, P_IME), e.arg)
        if t.v != 'potprogram':
            self.greska(e, '„%s“ није потпрограм, па не може да се позове.' % self.isecak(e.a))
        arg = self.argumenti(t.param, e.arg, e, self.isecak(e.a))
        return Izr('%s(%s)' % (u_zagradi(x, P_IME), arg), t.vraca or PRAZNO)

    def cpp_poziv(self, kod, arg):
        l = []
        for a in arg:
            while a.v == 'zagrade':
                a = a.a
            x = self.vrednost(a)
            if x.elementi is not None:
                self.greska(a, 'Скуп не може да се преда C++ функцији.')
            l.append(self.usko(x) if x.lit is not None else u_float(x.kod))
        return Izr('%s(%s)' % (kod, ', '.join(l)), CPP)

    def usko(self, x):
        """Текст за C++ функције: обичан UTF-8."""
        if len(x.lit) == 1 and 0 < ord(x.lit) < 128:
            return "'%s'" % navodnici(x.lit, "'")
        return '"%s"' % navodnici(x.lit)

    def pozovi(self, s, pristup, arg, e, objekat=None):
        self.proveri_pristup(s, e, objekat)
        p = s.podr
        if 'прекид' in p.direktive:
            self.greska(e, '„%s“ је обрада прекида. Њу позива процесор, а не програм.' % s.pisano)
        kod = self.argumenti(p.param, arg, e, s.pisano)
        if s.vrsta == 'metoda':
            s.koriscen = True
            ime = pristup + s.cpp
        else:
            ime = self.kval(s)
            if p.rekurzivan:  # ламбда која зове саму себе прима себе као први аргумент
                kod = ime + (', ' + kod if kod else '')
        return Izr('%s(%s)' % (ime, kod), p.vraca or PRAZNO)

    def argumenti(self, param, arg, e, ime):
        najmanje = len([p for p in param if p.podrazumevano is None])
        if not najmanje <= len(arg) <= len(param):
            koliko = str(len(param)) if najmanje == len(param) else '%d до %d' % (najmanje, len(param))
            self.greska(e, '„%s“ прима %s, а дато је %d.' % (ime, koliko + (' аргумент' if koliko[-1:] == '1' else ' аргумента' if koliko[-1:] in ('2', '3', '4') else ' аргумената'), len(arg)) if param
                        else '„%s“ не прима аргументе.' % ime)
        return ', '.join([self.argument(param[i], arg[i]) for i in range(len(arg))])

    def argument(self, p, a):
        t = pravi(p.tip)
        if t.v == 'otvoren':
            return self.otvoreni(p, t, a)
        if p.prenos != 'променљива' and not (p.prenos == 'конст' and t.v == 'klasa'):
            return self.za_tip(a, p.tip)
        x = self.vrednost(a)
        ta = pravi(x.tip)
        if not (isti(ta, t) or (t.v == 'klasa' and ta.v == 'klasa' and nasledjuje(ta, t))):
            self.greska(a, 'Овде треба променљива типа „%s“, а ово је %s.' % (opis(p.tip), opis(x.tip)))
        if not x.lv:
            self.greska(a, x.zasto or 'Овде мора да стоји променљива, јер потпрограм може да је промени.')
        if x.pak and ta.v != 'cpp':
            self.greska(a, 'Поље пакованог слога не може да се преда као „променљива“. Препиши га прво у обичну променљиву.')
        if x.tip.ispar and not p.tip.ispar:
            self.greska(a, 'Испарљива променљива не може да се преда као „променљива“.')
        return x.kod

    def otvoreni(self, p, t, a):
        x = self.vrednost(a)
        ta = pravi(x.tip)
        if x.elementi is not None:
            if p.prenos == 'променљива':
                self.greska(a, 'Овде мора да стоји променљива.')
            el = []
            for u, v, c in x.elementi:
                if v is not None:
                    self.greska(c, 'У низу се наводи свака вредност посебно.')
                el.append(self.prilagodi(u, t.nad, c, True))
            if not el:
                self.greska(a, 'Празан низ не може да се преда.')
            return 'srb::niz<%s, 0, %d>{{%s}}' % (self.cpp_tip(t.nad), len(el) - 1, ', '.join(el))
        if ta.v == 'cpp':
            return x.kod
        if ta.v not in ('niz', 'otvoren') or not isti(ta.nad, t.nad):
            self.greska(a, 'Овде треба низ од „%s“, а ово је %s.' % (opis(t.nad), opis(x.tip)))
        if p.prenos == 'променљива' and (not x.lv or (ta.v == 'otvoren' and ta.samo_cita)):
            self.greska(a, x.zasto or 'Овај низ је дат само за читање.')
        return u_float(x.kod)

    # ---- претварање типова ----

    def pretvori(self, t, e):
        if len(e.arg) != 1:
            self.greska(e, 'Претварање у тип прима једну вредност, на пример цео(х).')
        a = e.arg[0]
        while a.v == 'zagrade':
            a = a.a
        x = self.vrednost(a, t)
        c, u = pravi(t), pravi(x.tip)
        ime = self.cpp_tip(t)
        if x.elementi is not None:
            return Izr(self.prilagodi(x, t, a), t)
        if c.v == 'niska':
            if u.v not in ('niska', 'tekst', 'znak'):
                self.greska(e, 'Број се претвара у текст са у_ниску(…) или рниска(…).' if u.v in ('ceo', 'realan') else 'Ово не може да се претвори у ниску.')
            return Izr('%s(%s)' % (ime, x.kod), t)
        if x.lit is not None and len(x.lit) == 1:
            x, u = self.kao_znak(x), ZNAK
        kod = u_double(x.kod) if u is REALAN64 or c is REALAN64 else u_float(x.kod)
        prosti = ('ceo', 'realan', 'logicki', 'znak', 'nabrajanje')
        if c.v == 'cpp' or (c.v in prosti and u.v in prosti + ('cpp',)):
            k = x.konst
            if k is not None and c.v == 'ceo':
                k &= (1 << c.bita) - 1
                if c.znak and k >> (c.bita - 1):
                    k -= 1 << c.bita
            return Izr('static_cast<%s>(%s)' % (ime, kod), t, konst=k if c.v != 'realan' else None, stalno=x.stalno, prost=x.prost)
        if c.v == 'pok' and u.v in ('pok', 'ceo', 'cpp', 'nista'):
            return Izr('reinterpret_cast<%s>(%s)' % (ime, kod) if u.v != 'nista' else 'nullptr', t, prost=x.prost)
        if c.v == 'ceo' and u.v == 'pok':
            return Izr('reinterpret_cast<uint32_t>(%s)' % kod, PRIRODAN, prost=x.prost)
        if isti(c, u):
            return x
        self.greska(e, 'Тип „%s“ не може да се претвори у „%s“.' % (opis(x.tip), opis(t)))

    def kao_znak(self, x):
        if x.lit is None or len(x.lit) != 1 or ord(x.lit) > 65535:
            return x
        if not x.kod.startswith('u"'):  # именована константа
            return x
        return Izr("u'%s'" % navodnici(x.lit, "'"), ZNAK, stalno=True, prost=True, konst=ord(x.lit))

    def stane(self, k, t, c):
        if k is not None and t.min is not None and t.max is not None and not t.min <= k <= t.max:
            self.greska(c, 'Вредност %d не стаје у „%s“ (од %d до %d).' % (k, opis(t), t.min, t.max))

    def ne_moze(self, x, c, e, sta=''):
        u, t = pravi(x.tip), pravi(c)
        savet = ''
        if u.v == 'realan' and t.v == 'ceo':
            savet = ' Користи заокружи(…) или одсеци(…).'
        elif u.v in ('znak', 'nabrajanje') and t.v == 'ceo':
            savet = ' Користи редни(…).'
        elif u.v == 'ceo' and t.v == 'znak':
            savet = ' Користи знак_од(…).'
        elif u.v == 'ceo' and t.v == 'nabrajanje':
            savet = ' Напиши %s(…).' % opis(t)
        elif u.v == 'ceo' and t.v in ('niska', 'tekst'):
            savet = ' Користи у_ниску(…).'
        elif u.v == 'realan' and t.v in ('niska', 'tekst'):
            savet = ' Користи рниска(…, децимала).'
        elif u.v == 'ceo' and t.v == 'logicki':
            savet = ' Додај поређење, на пример <> 0.'
        elif u.v == 'tekst' and x.lit is not None and len(x.lit) == 1 and t.v == 'ceo':
            savet = ' Користи редни(…).'
        elif u.v in ('niska', 'tekst') and t.v == 'ceo':
            savet = ' Користи у_број(…).'
        elif t.v == 'potprogram' and u.v == 'potprogram':
            savet = ' Параметри или резултат се не слажу.'
        elif t.v == 'pok' and u.v != 'pok':
            savet = ' Можда испред недостаје @.'
        self.greska(e, '%sтреба „%s“, а ово је %s.%s' % (sta + ' ' if sta else 'Овде ', opis(c), 'текст' if u.v == 'tekst' else opis(x.tip), savet))

    def prilagodi(self, x, cilj, e, viticaste=False, sta=''):
        """Код вредности x за место где треба тип cilj, или порука о грешци."""
        c, u = pravi(cilj), pravi(x.tip)
        if x.tip is PRAZNO:
            self.greska(e, 'Ово је процедура, а овде треба вредност.')
        if x.elementi is not None:
            if c.v != 'skup':
                self.greska(e, 'Овде треба „%s“, а ово је скуп.' % opis(cilj))
            return self.skup_kod(x, c, e)
        if x.svojstvo and x.samo_pise:
            self.greska(e, 'Својство „%s“ може само да се уписује.' % x.svojstvo[0].pisano)
        if c.v == 'cpp':
            if x.lit is not None and x.kod.startswith('u"'):
                return self.usko(x)
            return u_float(x.kod)
        if u.v == 'cpp':
            if c.v == 'nabrajanje' or (viticaste and c.v in ('ceo', 'realan')):
                return 'static_cast<%s>(%s)' % (self.cpp_tip(cilj.isti_kao if cilj.ispar else cilj), x.kod)
            return u_float(x.kod)
        if c.v == 'ceo' and u.v == 'ceo':
            self.stane(x.konst, cilj, e)
            if viticaste and x.konst is None and self.podloga(cilj) != self.podloga(x.tip):
                return 'static_cast<%s>(%s)' % (self.podloga(cilj), x.kod)
            if viticaste and x.konst is not None and x.konst != (x.konst & 0x7FFFFFFF) and cilj.bita <= 32:
                return 'static_cast<%s>(%s)' % (self.podloga(cilj), x.kod) if x.konst >= 0 else x.kod
            return x.kod
        if c.v == 'realan' and u.v in ('ceo', 'realan'):
            dupli = c.podloga == 'double'
            kod = u_double(x.kod) if dupli or u.podloga == 'double' else u_float(x.kod)
            if viticaste and ((u.v == 'ceo' and (x.konst is None or abs(x.konst) > 1 << 24)) or (u.podloga == 'double' and not dupli)):
                return 'static_cast<%s>(%s)' % (c.podloga, kod)
            return kod
        if c.v == 'znak':
            z = self.kao_znak(x)
            if z.tip.v == 'znak':
                self.stane(z.konst if cilj.max != 65535 else None, cilj, e)
                return z.kod
            if u.v == 'tekst':
                self.greska(e, 'Овде треба један знак, а ово је текст.')
        elif c.v == 'niska':
            if u.v == 'tekst' and x.lit is not None and c.duzina and len(x.lit) > c.duzina:
                self.greska(e, 'Текст има %d знакова, а у „%s“ стаје %d.' % (len(x.lit), opis(cilj), c.duzina))
            if u.v in ('niska', 'tekst', 'znak'):
                return x.kod
        elif c.v == 'tekst' and u.v == 'tekst':
            return x.kod
        elif c.v == 'logicki' and u.v == 'logicki':
            return u_float(x.kod)
        elif c.v == 'nabrajanje' and u is c:
            if x.konst is not None:
                self.stane(x.konst, cilj, e)
            return x.kod
        elif c.v == 'pok':
            if u.v == 'nista':
                return x.kod
            if u.v == 'pok':
                if c.nad is None:
                    return x.kod
                if u.nad is None:
                    return 'static_cast<%s>(%s)' % (self.cpp_tip(cilj), x.kod)
                if isti(u.nad, c.nad) or (pravi(c.nad).v == 'klasa' and nasledjuje(u.nad, c.nad)):
                    return x.kod
        elif c.v == 'potprogram':
            if u.v == 'nista' or (u.v == 'potprogram' and isti(u, c)):
                return x.kod
        elif c.v in ('slog', 'klasa', 'niz', 'skup') and isti(c, u):
            return x.kod
        self.ne_moze(x, cilj, e, sta)

    def podloga(self, t):
        return pravi(t).podloga if t.ispar else t.podloga

    # ---- скупови ----

    def skup_kod(self, x, t, e):
        kod = self.cpp_tip(t) + '{}'
        for a, b, c in x.elementi:
            prvi = self.el_skupa(a, t, c)
            if b is None:
                kod += '.ukljuci(%s)' % prvi
            else:
                kod += '.ukljuci_opseg(%s, %s)' % (prvi, self.el_skupa(b, t, c))
        return kod

    def el_skupa(self, x, t, e):
        if x.konst is not None and t.min is not None and not t.min <= x.konst <= t.max and pravi(x.tip).v == pravi(t.nad).v:
            self.greska(e, 'Ова вредност не може да буде у скупу „%s“.' % opis(t))
        return self.prilagodi(x, t.nad, e)

    def medju(self, a, b, e):
        if b.elementi is None:
            t = pravi(b.tip)
            if t.v != 'skup':
                self.greska(e.b, 'После „међу“ иде скуп, а ово је %s.' % opis(b.tip))
            return Izr('%s.sadrzi(%s)' % (u_zagradi(b, P_IME), self.prilagodi(a, t.nad, e.a)), LOGICKI, prost=a.prost)
        a = self.kao_znak(a)
        if pravi(a.tip).v not in RED + ('cpp',):
            self.greska(e.a, 'У скупу могу да буду цели бројеви, знаци и набрајања, а ово је %s.' % opis(a.tip))
        delovi = b.elementi
        if not delovi:
            return Izr('false', LOGICKI, konst=0, stalno=True)
        x = a
        if not a.prost and (len(delovi) > 1 or delovi[0][1] is not None):
            x = Izr('v', a.tip, prost=True)
        prio, l = P_ILI, []
        for u, v, c in delovi:
            if v is None:
                p = self.poredi('=', x, u, c)
            else:
                p1, p2 = self.poredi('>=', x, u, c), self.poredi('<=', x, v, c)
                p = Izr('%s && %s' % (u_zagradi(p1, P_JED), u_zagradi(p2, P_JED)), LOGICKI, P_I)
            l.append(p)
        if len(l) == 1:
            kod, prio = l[0].kod, l[0].prio
        else:
            kod = ' || '.join([u_zagradi(p, P_JED) for p in l])
        if x is not a:
            return Izr('[&](%s v) { return %s; }(%s)' % (self.cpp_tip(pravi(a.tip)) if pravi(a.tip).v != 'cpp' else 'auto', kod, u_float(a.kod)), LOGICKI)
        return Izr(kod, LOGICKI, prio, prost=a.prost)

    # ---- оператори ----

    def i_unarni(self, e, cilj):
        op = e.op
        x = self.vrednost(e.a, cilj)
        t = pravi(x.tip)
        svoj = self.svoj_operator(op, [x], e)
        if svoj:
            return svoj
        if op == 'не':
            if t.v == 'logicki' or (t.v == 'cpp' and cilj is LOGICKI):
                return Izr('!' + u_zagradi(x, P_UNARNI), LOGICKI, P_UNARNI, prost=x.prost, stalno=x.stalno, konst=None if x.konst is None else 1 - x.konst)
            if t.v in ('ceo', 'cpp'):
                return Izr('~' + u_zagradi(x, P_UNARNI), CPP if t.v == 'cpp' else self.unapredjen(x.tip), P_UNARNI, prost=x.prost, stalno=x.stalno)
            self.greska(e, '„Не“ иде уз логичку вредност или цео број, а ово је %s.' % opis(x.tip))
        if t.v not in ('ceo', 'realan', 'cpp'):
            self.greska(e, 'Знак „%s“ иде уз број, а ово је %s.' % (op, opis(x.tip)))
        if op == '+':
            return x
        rez = x.tip if t.v != 'ceo' else self.unapredjen(x.tip)
        k = None if x.konst is None else -x.konst
        if k is not None:
            if k == CEO.min:
                return Izr('INT32_MIN', CEO, konst=k, stalno=True, prost=True)
            rez = CEO if k >= CEO.min else CEO64
            if x.broj and x.konst > CEO.max:
                return Izr('-%dLL' % x.konst, CEO64, P_UNARNI, konst=k, stalno=True, prost=True)
        elif rez is PRIRODAN:
            return Izr('-static_cast<int64_t>(%s)' % x.kod, CEO64, P_UNARNI, prost=x.prost, stalno=x.stalno)
        kod = u_zagradi(x, P_MNOZ)
        if kod.startswith('-'):
            kod = '(%s)' % kod
        return Izr('-' + kod, rez, P_UNARNI if x.prio >= P_UNARNI else P_MNOZ, konst=k, prost=x.prost, stalno=x.stalno)

    def unapredjen(self, t):
        """Тип у коме C++ рачуна са овим типом."""
        t = pravi(t)
        if t.v != 'ceo':
            return t
        return CEO if t.bita < 32 else (CEO if t.znak else PRIRODAN) if t.bita == 32 else (CEO64 if t.znak else PRIRODAN64)

    def i_binarni(self, e, cilj):
        op = {'<<': 'помл', '>>': 'помд'}.get(e.op, e.op)
        logicki = LOGICKI if op in ('и', 'или', 'ексили') and cilj is LOGICKI else None
        a = self.vrednost(e.a, logicki)
        if op == 'међу':
            return self.medju(a, self.vrednost(e.b), e)
        b = self.vrednost(e.b, logicki)
        svoj = self.svoj_operator(op, [a, b], e)
        if svoj:
            return svoj
        if op in POREDJENJA:
            return self.poredi(op, a, b, e)
        if op in ARITMETIKA:
            return self.racun(op, a, b, e)
        return self.bitovi(op, a, b, e)

    def svoj_operator(self, op, x, e):
        """Оператор који је програм или модул дефинисао за своје типове."""
        slozen = [a for a in x if a.elementi is None and pravi(a.tip).v in ('slog', 'klasa', 'niz', 'nabrajanje')]
        if not slozen:
            return None
        kandidati = [o for o in self.operatori if o.ime == op and len(o.podr.param) == len(x)]
        for tacno in (True, False):
            for o in kandidati:
                moze = True
                for i in range(len(x)):
                    p, u = pravi(o.podr.param[i].tip), pravi(x[i].tip)
                    if not (isti(p, u) if tacno else self.moze_u(u, p)):
                        moze = False
                if moze:
                    cvorovi = [e.a, e.b] if len(x) == 2 else [e.a]
                    kod = []
                    for i in range(len(x)):
                        p = o.podr.param[i]
                        if p.prenos == 'променљива' and not x[i].lv:
                            self.greska(cvorovi[i], x[i].zasto or 'Овде мора да стоји променљива.')
                        kod.append(Izr(self.prilagodi(x[i], p.tip, cvorovi[i]), p.tip, x[i].prio))
                    o.koriscen = True
                    if o.cpp == 'op_del_':
                        return Izr('%s(%s)' % (self.kval(o), ', '.join([k.kod for k in kod])), o.podr.vraca)
                    znak = o.cpp[8:]
                    if len(x) == 1:
                        return Izr(znak + u_zagradi(kod[0], P_UNARNI), o.podr.vraca, P_UNARNI)
                    prio = {'+': P_SAB, '-': P_SAB, '*': P_MNOZ, '/': P_MNOZ, '%': P_MNOZ, '<<': P_POM, '>>': P_POM, '==': P_JED, '!=': P_JED,
                            '&': P_IB, '|': P_ILIB, '^': P_XB}.get(znak, P_POR)
                    return Izr('%s %s %s' % (u_zagradi(kod[0], prio), znak, u_zagradi(kod[1], prio + 1)), o.podr.vraca, prio)
        if pravi(slozen[0].tip).v == 'nabrajanje':
            return None
        if len(x) == 2 and op in ('=', '<>') and pravi(x[0].tip).v == 'cpp' or len(x) == 2 and pravi(x[1].tip).v == 'cpp':
            return None
        self.greska(e, 'Оператор „%s“ не постоји за %s.' % (op, ' и '.join(['„%s“' % opis(a.tip) if a.elementi is None else 'скуп' for a in x])))

    def moze_u(self, u, p):
        return isti(u, p) or (p.v == 'realan' and u.v in ('ceo', 'realan')) or (p.v == 'ceo' and u.v == 'ceo') or \
            (p.v == 'niska' and u.v in ('niska', 'tekst', 'znak'))

    def bin(self, znak, prio, a, b, tip, **p):
        """Спаја две стране, са заградама где их C++ тражи или где без њих упозорава."""
        la, lb = prio, prio + 1
        if prio in (P_IB, P_XB, P_ILIB):
            la = lb = P_UNARNI
            if a.prio == prio and a.znak_op == znak:
                la = prio
        elif prio == P_POM:
            la = lb = P_MNOZ + 1
        elif prio == P_ILI:
            la = P_JED if a.prio != P_ILI else P_ILI
            lb = P_JED
        elif prio == P_I:
            la = P_JED if a.prio != P_I else P_I
            lb = P_JED
        elif prio in (P_JED, P_POR):
            la = lb = P_POM + 1
        kb = u_zagradi(b, lb)
        x = Izr('%s %s %s' % (u_zagradi(a, la), znak, kb), tip, prio, prost=a.prost and b.prost, stalno=a.stalno and b.stalno, **p)
        x.znak_op = znak
        return x

    def prosiri(self, x):
        """Рачун у 64 бита, кад би C++ помешао бројеве са знаком и без њега."""
        return Izr('static_cast<int64_t>(%s)' % x.kod, CEO64, konst=x.konst, prost=x.prost, stalno=x.stalno)

    def uskladi(self, a, b):
        """Заједнички тип два цела броја."""
        ta, tb = self.unapredjen(a.tip), self.unapredjen(b.tip)
        if ta is tb:
            return a, b, ta
        if PRIRODAN64 in (ta, tb):
            return a, b, PRIRODAN64
        if CEO64 in (ta, tb):
            return a, b, CEO64
        if ta is PRIRODAN and moze_minus(b):
            return a, self.prosiri(b), CEO64
        if tb is PRIRODAN and moze_minus(a):
            return self.prosiri(a), b, CEO64
        return a, b, PRIRODAN

    def racun(self, op, a, b, e):
        ta, tb = pravi(a.tip), pravi(b.tip)
        if a.elementi is not None or b.elementi is not None or ta.v == 'skup' or tb.v == 'skup':
            return self.racun_skupa(op, a, b, e)
        if op == '+' and (ta.v in ('niska', 'tekst', 'znak') or tb.v in ('niska', 'tekst', 'znak')):
            for x, c in ((a, e.a), (b, e.b)):
                if pravi(x.tip).v not in ('niska', 'tekst', 'znak'):
                    self.ne_moze(x, NISKA, c)
            if ta.v != 'niska' and tb.v != 'niska':
                a = Izr('srb::niska(%s)' % a.kod, NISKA, prost=a.prost)
            return self.bin('+', P_SAB, a, b, NISKA)
        if ta.v == 'pok' or tb.v == 'pok':
            if op in ('+', '-') and ta.v == 'pok' and ta.nad is not None:
                if tb.v in ('ceo', 'cpp'):
                    return self.bin(op, P_SAB, a, b, a.tip)
                if tb.v == 'pok' and op == '-' and isti(ta, tb):
                    return self.bin(op, P_SAB, a, b, CEO)
            self.greska(e, 'Са показивачима може само п + број, п - број и п1 - п2.')
        brojevi = ('ceo', 'realan', 'cpp')
        for x, c in ((a, e.a), (b, e.b)):
            if pravi(x.tip).v not in brojevi:
                self.greska(c, 'Уз „%s“ иде број, а ово је %s.%s' % (op, opis(x.tip), ' Користи редни(…).' if pravi(x.tip).v in RED else ''))
        prio = ARITMETIKA[op]
        if op in ('дел', 'ост'):
            for x, c in ((a, e.a), (b, e.b)):
                if pravi(x.tip).v == 'realan':
                    self.greska(c, '„%s“ ради само са целим бројевима. За реалне је /.' % op)
            if b.konst == 0:
                self.greska(e.b, 'Дељење нулом.')
        if ta.v == 'cpp' or tb.v == 'cpp':
            if op == '/':
                a = self.kao_realan(a)
                return self.bin('/', prio, a, b, REALAN)
            rez = REALAN if 'realan' in (ta.v, tb.v) else CPP
            return self.bin({'дел': '/', 'ост': '%'}.get(op, op), prio, a, b, rez)
        if ta.v == 'realan' or tb.v == 'realan' or op == '/':
            if ta.v == 'ceo' and tb.v == 'ceo':
                a = self.kao_realan(a)
            dupli = ta.podloga == 'double' or tb.podloga == 'double'
            x = self.bin(op, prio, a, b, REALAN64 if dupli else REALAN)
            if dupli:
                x.kod = u_double(x.kod)
            if op == '/' and b.konst == 0:
                self.greska(e.b, 'Дељење нулом.')
            return x
        a, b, t = self.uskladi(a, b)
        k = None
        if a.konst is not None and b.konst is not None:
            k = self.izracunaj(op, a.konst, b.konst)
            if not t.min <= k <= t.max and t.bita == 32:
                a, t = self.prosiri(a), CEO64
        return self.bin({'дел': '/', 'ост': '%'}.get(op, op), prio, a, b, t, konst=k)

    def izracunaj(self, op, a, b):
        if op == '+':
            return a + b
        if op == '-':
            return a - b
        if op == '*':
            return a * b
        q = abs(a) // abs(b)  # C++ одсеца ка нули
        if (a < 0) != (b < 0):
            q = -q
        return q if op == 'дел' else a - q * b

    def kao_realan(self, x):
        if x.konst is not None and x.kod == str(x.konst):
            return Izr(x.kod + '.0' + SUFIKS, REALAN, stalno=True, prost=True)
        return Izr('static_cast<%s>(%s)' % (TIPR, x.kod), REALAN, stalno=x.stalno, prost=x.prost)

    def racun_skupa(self, op, a, b, e):
        if op not in ('+', '-', '*'):
            self.greska(e, 'Са скуповима иду само +, - и *.')
        for x, c in ((a, e.a), (b, e.b)):
            if x.elementi is None and pravi(x.tip).v != 'skup':
                self.greska(c, 'Уз скуп иде други скуп, а ово је %s. Један елемент се додаје са укључи(скуп, елемент).' % opis(x.tip))
        if a.elementi is not None and b.elementi is not None:
            if op != '+':
                self.greska(e, 'Бар један од скупова мора да буде променљива.')
            return Izr('', PRAZAN_SKUP, elementi=a.elementi + b.elementi)
        t = a.tip if a.elementi is None else b.tip
        a = Izr(self.prilagodi(a, t, e.a), t, a.prio if a.elementi is None else P_IME)
        b = Izr(self.prilagodi(b, t, e.b), t, b.prio if b.elementi is None else P_IME)
        return self.bin(op, ARITMETIKA[op], a, b, t)

    def bitovi(self, op, a, b, e):
        ta, tb = pravi(a.tip), pravi(b.tip)
        if op in ('помл', 'помд'):
            for x, c in ((a, e.a), (b, e.b)):
                if pravi(x.tip).v not in ('ceo', 'cpp'):
                    self.greska(c, '„%s“ помера битове целог броја, а ово је %s.' % (op, opis(x.tip)))
            t = CPP if ta.v == 'cpp' else self.unapredjen(a.tip)
            k = None
            if a.konst is not None and b.konst is not None and 0 <= b.konst < 64:
                k = a.konst << b.konst if op == 'помл' else a.konst >> b.konst
                if op == 'помл' and t is CEO and k > CEO.max:
                    t = PRIRODAN if k <= PRIRODAN.max else CEO64
                    a = Izr(a.kod + 'u', t, konst=a.konst) if a.broj and t is PRIRODAN else \
                        Izr('static_cast<%s>(%s)' % (t.podloga, a.kod), t, konst=a.konst, stalno=a.stalno)
            return self.bin('<<' if op == 'помл' else '>>', P_POM, a, b, t, konst=k)
        if 'logicki' in (ta.v, tb.v):
            for x, c in ((a, e.a), (b, e.b)):
                if pravi(x.tip).v not in ('logicki', 'cpp'):
                    self.greska(c, '„%s“ овде спаја логичке вредности, а ово је %s. Можда недостају заграде око поређења.' % (op, opis(x.tip)))
            if op == 'ексили':
                return self.bin('!=', P_JED, a, b, LOGICKI)
            return self.bin('&&' if op == 'и' else '||', P_I if op == 'и' else P_ILI, a, b, LOGICKI)
        for x, c in ((a, e.a), (b, e.b)):
            if pravi(x.tip).v not in ('ceo', 'cpp'):
                self.greska(c, '„%s“ ради са логичким вредностима или целим бројевима, а ово је %s.' % (op, opis(x.tip)))
        k = None
        if a.konst is not None and b.konst is not None and a.konst >= 0 and b.konst >= 0:
            k = a.konst & b.konst if op == 'и' else a.konst | b.konst if op == 'или' else a.konst ^ b.konst
        if 'cpp' in (ta.v, tb.v):
            t = CPP
        else:
            ua, ub = self.unapredjen(a.tip), self.unapredjen(b.tip)
            t = PRIRODAN64 if PRIRODAN64 in (ua, ub) else CEO64 if CEO64 in (ua, ub) else PRIRODAN if PRIRODAN in (ua, ub) else CEO
        return self.bin({'и': '&', 'или': '|', 'ексили': '^'}[op], {'и': P_IB, 'или': P_ILIB, 'ексили': P_XB}[op], a, b, t, konst=k)

    def poredi(self, op, a, b, e):
        znak = POREDJENJA[op]
        prio = P_JED if op in ('=', '<>') else P_POR
        ta, tb = pravi(a.tip), pravi(b.tip)
        cb = getattr(e, 'b', e)
        if a.elementi is not None or b.elementi is not None or ta.v == 'skup' or tb.v == 'skup':
            return self.poredi_skupove(op, a, b, e)
        tekstovi = ('niska', 'tekst', 'znak')
        if ta.v in tekstovi and tb.v in tekstovi:
            if ta.v == 'niska' or tb.v == 'niska':
                return self.bin(znak, prio, a, b, LOGICKI)
            za, zb = self.kao_znak(a), self.kao_znak(b)
            if za.tip.v == 'znak' and zb.tip.v == 'znak':
                return self.bin(znak, prio, za, zb, LOGICKI)
            return self.bin(znak, prio, Izr('srb::niska(%s)' % a.kod, NISKA, prost=True), b, LOGICKI)
        brojevi = ('ceo', 'realan')
        if ta.v in brojevi and tb.v in brojevi:
            if ta.v == 'ceo' and tb.v == 'ceo':
                a, b, t = self.uskladi(a, b)
                k = None
                if a.konst is not None and b.konst is not None:
                    x, y = a.konst, b.konst
                    k = int({'=': x == y, '<>': x != y, '<': x < y, '<=': x <= y, '>': x > y, '>=': x >= y}[op])
                return self.bin(znak, prio, a, b, LOGICKI, konst=k)
            x = self.bin(znak, prio, a, b, LOGICKI)
            x.kod = u_double(x.kod) if ta.podloga == 'double' or tb.podloga == 'double' else u_float(x.kod)
            return x
        slaze = ta.v == 'cpp' or tb.v == 'cpp' or (ta.v == tb.v == 'logicki') or (ta.v == 'nabrajanje' and ta is tb) or \
            ('nista' in (ta.v, tb.v) and (ta.v in ('pok', 'potprogram', 'nista') and tb.v in ('pok', 'potprogram', 'nista'))) or \
            (ta.v == tb.v == 'pok' and (ta.nad is None or tb.nad is None or isti(ta, tb) or nasledjuje(ta.nad, tb.nad) or nasledjuje(tb.nad, ta.nad))) or \
            (ta.v == tb.v == 'potprogram')
        if not slaze:
            if ta.v in ('znak', 'nabrajanje', 'ceo', 'realan', 'pok') and tb.v != 'slog':
                self.ne_moze(b, a.tip, cb)
            self.greska(e, 'Не може да се пореди „%s“ са „%s“.' % (opis(a.tip), opis(b.tip)))
        if ta.v in ('pok', 'potprogram', 'nista') and op not in ('=', '<>') and 'nista' in (ta.v, tb.v):
            self.greska(e, 'Са „ништа“ се пореди само = и <>.')
        if ta.v == 'cpp' and b.lit is not None:
            b = Izr(self.usko(b), CPP)
        x = self.bin(znak, prio, a, b, LOGICKI)
        x.kod = u_float(x.kod)
        return x

    def poredi_skupove(self, op, a, b, e):
        if a.elementi is not None and b.elementi is not None:
            self.greska(e, 'Бар један од скупова мора да буде променљива.')
        t = a.tip if a.elementi is None else b.tip
        if pravi(t).v != 'skup' or op in ('<', '>'):
            self.greska(e, 'Скупови се пореде са =, <>, <= и >=.')
        ka, kb = self.prilagodi(a, t, getattr(e, 'a', e)), self.prilagodi(b, t, getattr(e, 'b', e))
        a = Izr(ka, t, a.prio if a.elementi is None else P_IME)
        b = Izr(kb, t, b.prio if b.elementi is None else P_IME)
        if op == '=':
            return self.bin('==', P_JED, a, b, LOGICKI)
        if op == '<>':
            return Izr('!(%s)' % self.bin('==', P_JED, a, b, LOGICKI).kod, LOGICKI, P_UNARNI)
        if op == '>=':
            a, b = b, a
        return self.bin('==', P_JED, self.bin('-', P_SAB, a, b, t), Izr(self.cpp_tip(t) + '{}', t), LOGICKI)

    # ---- уграђене речи ----

    def ugradjeno(self, n, e, arg, cilj):
        ime = n.ime
        broj = {'пиши': None, 'пиширед': None, 'увећај': (1, 2), 'умањи': (1, 2), 'укључи': (2, 2), 'искључи': (2, 2)}.get(ime, (1, 1))
        if broj and not broj[0] <= len(arg) <= broj[1]:
            self.greska(e, '„%s“ прима %s.' % (n.pisano, 'један аргумент' if broj == (1, 1) else 'један или два аргумента' if broj == (1, 2) else 'скуп и елемент'))
        if ime in ('пиши', 'пиширед'):
            l = []
            for a in arg:
                x = self.vrednost(a)
                v = pravi(x.tip).v
                if x.elementi is not None or v not in ('ceo', 'realan', 'logicki', 'znak', 'niska', 'tekst', 'cpp'):
                    self.greska(a, '„%s“ не може да испише %s.%s' % (n.pisano, 'скуп' if x.elementi is not None else opis(x.tip),
                                                                   ' Користи редни(…).' if v == 'nabrajanje' else ''))
                l.append(u_float(x.kod))
            return Izr('srb::%s(%s)' % ('pisxi' if ime == 'пиши' else 'pisxired', ', '.join(l)), PRAZNO)
        if ime in ('нови', 'ослободи'):
            x = self.vrednost(arg[0])
            t = pravi(x.tip)
            if t.v == 'cpp':
                self.greska(arg[0], '„%s“ не зна тип овог показивача.' % n.pisano)
            if t.v != 'pok' or t.nad is None:
                self.greska(arg[0], '„%s“ прима показивач са типом, а ово је %s.' % (n.pisano, opis(x.tip)))
            if ime == 'ослободи':
                return Izr('delete %s' % u_zagradi(x, P_UNARNI), PRAZNO)
            if not x.lv:
                self.greska(arg[0], x.zasto or 'Овде мора да стоји променљива.')
            self.proveri_apstraktnu(t.nad, arg[0])
            return Izr('%s = new %s()' % (x.kod, self.cpp_tip(pravi(t.nad) if t.nad.ispar else t.nad)), PRAZNO)
        if ime in ('увећај', 'умањи'):
            return self.uvecaj(ime, arg)
        if ime in ('укључи', 'искључи'):
            s = self.vrednost(arg[0])
            t = pravi(s.tip)
            if t.v != 'skup' or s.elementi is not None:
                self.greska(arg[0], 'Први аргумент мора да буде скуп.')
            if not s.lv:
                self.greska(arg[0], s.zasto or 'Овде мора да стоји променљива.')
            el = self.el_skupa(self.vrednost(arg[1], t.nad), t, arg[1])
            return Izr('%s.%s(%s)' % (u_zagradi(s, P_IME), 'ukljuci' if ime == 'укључи' else 'iskljuci', el), PRAZNO)
        if ime == 'величина_у_бајтовима':
            t = self.kao_tip(arg[0])
            return Izr('sizeof(%s)' % (self.cpp_tip(t) if t else self.vrednost(arg[0]).kod), PRIRODAN, stalno=True, prost=True)
        if ime in ('најнижи', 'највиши'):
            return self.granica_od(ime == 'највиши', n, arg[0])
        if ime == 'дужина':
            x = self.vrednost(arg[0])
            t = pravi(x.tip)
            if t.v == 'tekst':
                return Izr(str(len(x.lit)), CEO, konst=len(x.lit), stalno=True, prost=True) if x.lit is not None else \
                    Izr('srb::niska(%s).duzxina' % x.kod, CEO)
            if t.v == 'znak':
                return Izr('1', CEO, konst=1, stalno=True, prost=True)
            if t.v not in ('niska', 'niz', 'otvoren'):
                self.greska(arg[0], '„Дужина“ прима ниску или низ, а ово је %s.' % opis(x.tip))
            k = t.max - t.min + 1 if t.v == 'niz' and t.min is not None and t.max is not None else None
            return Izr(u_zagradi(x, P_IME) + '.duzxina', CEO, prost=x.prost, konst=k, stalno=k is not None)
        x = self.kao_znak(self.vrednost(arg[0]))
        t = pravi(x.tip)
        if t.v not in RED + ('cpp',):
            self.greska(arg[0], '„%s“ прима знак, набрајање или цео број, а ово је %s.' % (n.pisano, opis(x.tip)))
        if ime == 'редни':
            return Izr('static_cast<int32_t>(%s)' % x.kod, CEO, konst=x.konst, stalno=x.stalno, prost=x.prost)
        jedan = Izr('1', CEO, konst=1, stalno=True, prost=True)
        k = None if x.konst is None else x.konst + (1 if ime == 'следећи' else -1)
        if k is not None and t.min is not None and not t.min <= k <= t.max:
            self.greska(e, 'Ово је %s вредност типа „%s“.' % ('последња' if ime == 'следећи' else 'прва', opis(x.tip)))
        zbir = self.bin('+' if ime == 'следећи' else '-', P_SAB, x, jedan, CEO)
        if t.v in ('ceo', 'cpp'):
            zbir.tip, zbir.konst = self.unapredjen(x.tip), k
            return zbir
        return Izr('static_cast<%s>(%s)' % (self.cpp_tip(t), zbir.kod), t, konst=k, stalno=x.stalno, prost=x.prost)

    def kao_tip(self, e):
        """Тип, ако је израз име типа."""
        if e.v == 'ime':
            s, o = self.nadji(e.ime)
            if s is not None:
                return s.tip if s.vrsta == 'tip' else None
            return PROSTI.get(e.ime)
        if e.v == 'clan' and e.a.v == 'ime':
            s, o = self.nadji(e.a.ime)
            if s is not None and s.vrsta == 'modul':
                c = s.modul.opseg.imena.get(e.clan.ime)
                return c.tip if c is not None and c.vrsta == 'tip' else None
        return None

    def granica_od(self, gornja, n, a):
        t = self.kao_tip(a)
        x = None
        if t is None:
            x = self.vrednost(a)
            t = x.tip
        c = pravi(t)
        if c.v == 'otvoren':
            return Izr('%s.duzxina - 1' % u_zagradi(x, P_IME), CEO, P_SAB, prost=x.prost) if gornja else Izr('0', CEO, konst=0, stalno=True, prost=True)
        if c.v == 'niska':
            if x is None or not gornja:
                k = c.duzina if gornja else 1
                return Izr(str(k), CEO, konst=k, stalno=True, prost=True)
            return Izr(u_zagradi(x, P_IME) + '.duzxina', CEO, prost=x.prost)
        koja = 'max' if gornja else 'min'
        tip = c.indeks if c.v == 'niz' else c.nad if c.v == 'skup' else t
        izvor = c if c.v in ('niz', 'skup') else t
        if pravi(tip).v not in RED:
            self.greska(a, '„%s“ прима низ, ниску или тип са редоследом, а ово је %s.' % (n.pisano, opis(t)))
        k = getattr(izvor, koja)
        kod = self.gran(izvor, koja)
        if pravi(tip).v == 'znak' and k is not None:
            kod = 'static_cast<char16_t>(%d)' % k if k < 32 or k > 0x2000 else "u'%s'" % navodnici(chr(k), "'")
        elif pravi(tip).v == 'logicki':
            kod = 'true' if k else 'false'
        rez = tip if pravi(tip).v != 'ceo' else (CEO if k is None or CEO.min <= k <= CEO.max else tip)
        return Izr(kod, rez, P_IME if kod.replace('_', '').isalpha() or kod.isdigit() else P_UNARNI, konst=k, stalno=True, prost=True)

    def uvecaj(self, ime, arg):
        x = self.vrednost(arg[0])
        t = pravi(x.tip)
        if t.v not in RED + ('pok', 'cpp', 'realan') or t.v == 'logicki':
            self.greska(arg[0], '„%s“ мења цео број, знак, набрајање или показивач, а ово је %s.' % (ime, opis(x.tip)))
        if not x.lv:
            self.greska(arg[0], x.zasto or 'Овде мора да стоји променљива.')
        znak = '+' if ime == 'увећај' else '-'
        k = Izr('1', CEO, konst=1) if len(arg) == 1 else self.vrednost(arg[1], CEO)
        if pravi(k.tip).v not in ('ceo', 'cpp') + (('realan',) if t.v == 'realan' else ()):
            self.ne_moze(k, CEO, arg[1])
        if t.v == 'nabrajanje':
            zbir = self.bin(znak, P_SAB, x, k, CEO)
            return Izr('%s = static_cast<%s>(%s)' % (x.kod, self.cpp_tip(t), zbir.kod), PRAZNO)
        if x.tip.ispar and x.prost:
            return Izr('%s = %s' % (x.kod, self.bin(znak, P_SAB, x, k, CEO).kod), PRAZNO)
        if len(arg) == 1:
            return Izr(u_zagradi(x, P_IME) + znak + znak, PRAZNO)
        return Izr('%s %s= %s' % (x.kod, znak, u_float(k.kod)), PRAZNO)

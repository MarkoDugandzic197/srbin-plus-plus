"""Типови, симболи и опсези важења имена."""
from .reci import TIPOVI
from .slova import u_cpp_ime


class Tip:
    """v: ceo, realan, logicki, znak, niska, tekst (стални текст u"…"), pok, nista, niz, otvoren,
    skup, slog, klasa, potprogram, nabrajanje, cpp (C++ тип о коме се не зна ништа), prazno."""
    def __init__(self, v, ime, **p):
        self.v = v
        self.ime = ime            # како се зове у порукама
        self.cpp = None           # C++ име без простора имена
        self.ns = None            # простор имена у коме је
        self.podloga = None       # основни C++ тип за просте типове
        self.bita = 0
        self.znak = True
        self.nad = None           # на шта показује, односно тип елемента
        self.min = self.max = None          # границе, ако су познате
        self.min_kod = self.max_kod = None  # границе како се пишу у C++-у
        self.duzina = None        # ниска[N]
        self.polja = []           # слог: симболи поља; набрајање: симболи вредности
        self.clanovi = {}         # класа: име → симбол
        self.osnova = None
        self.param = []
        self.vraca = None
        self.ispar = False
        self.pakovano = False
        self.potpun = True        # нетачно док је класа само најављена
        self.nivo = 0
        self.isti_kao = None      # испарљива копија и опсег набрајања показују на прави тип
        self.kod_ns = None        # простор имена у коме важе min_kod и max_kod
        self.indeks = None        # низ: тип места
        self.samo_cita = False    # отворен низ који није „променљива“
        for k in p:
            setattr(self, k, p[k])


def prost(ime):
    cpp, v, bita, znak = TIPOVI[ime]
    t = Tip(v, ime, podloga=cpp, bita=bita, znak=znak)
    if v == 'ceo':
        t.min = -(1 << (bita - 1)) if znak else 0
        t.max = (1 << (bita - (1 if znak else 0))) - 1
    elif v == 'logicki':
        t.min, t.max = 0, 1
    elif v == 'znak':
        t.min, t.max = 0, 65535
    elif v == 'niska':
        t.duzina = 255
    return t


PROSTI = {}
for _ime in TIPOVI:
    PROSTI[_ime] = prost(_ime)
CEO = PROSTI['цео']
PRIRODAN = PROSTI['природан']
CEO64 = PROSTI['цео64']
PRIRODAN64 = PROSTI['природан64']
REALAN = PROSTI['реалан']
REALAN64 = PROSTI['реалан64']
LOGICKI = PROSTI['логички']
ZNAK = PROSTI['знак']
NISKA = PROSTI['ниска']
POKAZIVAC = PROSTI['показивач']
TEKST = Tip('tekst', 'текст')
CPP = Tip('cpp', 'C++ тип')
NISTA = Tip('nista', 'ништа')
PRAZNO = Tip('prazno', 'процедура')
PRAZAN_SKUP = Tip('skup', 'скуп')

RED = ('ceo', 'znak', 'nabrajanje', 'logicki')  # типови са редоследом


def pravi(t):
    while t.isti_kao is not None:
        t = t.isti_kao
    return t


def isparljiv(t):
    n = Tip(t.v, t.ime)
    for k in ('cpp', 'ns', 'podloga', 'bita', 'znak', 'nad', 'min', 'max', 'min_kod', 'max_kod', 'duzina', 'polja', 'clanovi',
              'osnova', 'param', 'vraca', 'pakovano', 'nivo', 'kod_ns', 'indeks', 'samo_cita'):
        setattr(n, k, getattr(t, k))
    n.isti_kao = t
    n.ispar = True
    return n


def isti(a, b):
    """Да ли су типови потпуно исти, као што мора да буде за параметар „променљива“."""
    a, b = pravi(a), pravi(b)
    if a is b or a.v == 'cpp' or b.v == 'cpp':
        return True
    if a.v != b.v:
        return False
    if a.v in ('ceo', 'realan', 'znak', 'logicki'):
        return a.podloga == b.podloga
    if a.v == 'niska':
        return a.duzina == b.duzina
    if a.v == 'pok':
        return (a.nad is None) == (b.nad is None) and (a.nad is None or isti(a.nad, b.nad))
    if a.v == 'niz' or a.v == 'skup':
        return a.min == b.min and a.max == b.max and (a.v == 'skup' or isti(a.nad, b.nad))
    if a.v == 'otvoren':
        return isti(a.nad, b.nad)
    if a.v == 'potprogram':
        if len(a.param) != len(b.param) or (a.vraca is None) != (b.vraca is None):
            return False
        for i in range(len(a.param)):
            if a.param[i].prenos != b.param[i].prenos or not isti(a.param[i].tip, b.param[i].tip):
                return False
        return a.vraca is None or isti(a.vraca, b.vraca)
    return False


def nasledjuje(a, b):
    """Да ли је класа a иста као b или њена наследница."""
    a, b = pravi(a), pravi(b)
    while a is not None:
        if a is b:
            return True
        a = pravi(a.osnova) if a.osnova else None
    return False


class Param:
    def __init__(self, prenos, tip, ime='', podrazumevano=None):
        self.prenos = prenos    # None, 'променљива' или 'конст'
        self.tip = tip
        self.ime = ime
        self.podrazumevano = podrazumevano


class Simbol:
    """vrsta: konst, tip, prom, polje, param, potprogram, metoda, svojstvo, vrednost, modul, oznaka."""
    def __init__(self, vrsta, ime, pisano, tip=None, **p):
        self.vrsta = vrsta
        self.ime = ime
        self.pisano = pisano
        self.tip = tip
        self.cpp = None
        self.ns = None
        self.od = self.do = 0
        self.vrednost = None      # константа: цео број, ако је познат
        self.nepromenljiv = False
        self.koriscen = False
        self.nivo = 0             # дубина потпрограма у коме је декларисан
        self.podr = None          # потпрограм: вратa, параметри, директиве
        self.vlasnik = None       # класа
        self.vidljivost = 'јавно'
        self.lit = None           # константа: текст
        self.van_petlje = True    # бројач: да ли се чита и ван своје петље
        self.cita = self.pise = None
        self.modul = None
        for k in p:
            setattr(self, k, p[k])


class Potprogram:
    def __init__(self):
        self.vrsta = 'процедура'
        self.param = []
        self.vraca = None
        self.direktive = {}
        self.ima_telo = False
        self.najavljen = False
        self.rekurzivan = False


class Opseg:
    """Имена једног нивоа: датотека, потпрограм, класа или „са“."""
    def __init__(self, vrsta, spolja=None, klasa=None):
        self.vrsta = vrsta
        self.imena = {}
        self.cpp = {}
        self.spolja = spolja
        self.klasa = klasa
        self.pristup = ''


def novi_simbol(vrsta, n, tip=None, **p):
    s = Simbol(vrsta, n.ime, n.pisano, tip, **p)
    s.cpp = n.ime if n.cpp else u_cpp_ime(n.ime)
    s.od, s.do = n.od, n.do
    return s

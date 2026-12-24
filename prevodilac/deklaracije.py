"""Декларације: типови, константе, променљиве, потпрограми и класе."""
from .izrazi import Izr, u_float, opis, OPERATOR_CPP
from .lekser import Greska
from .naredbe import uvuci, prebroj, SIRINA
from .slova import ZAUZETO, u_cpp_ime
from .tipovi import (Tip, Simbol, Param, Potprogram, Opseg, novi_simbol, pravi, isti, isparljiv, PROSTI, CEO, PRIRODAN,
                     TEKST, CPP, RED)

PROSTE_VRSTE = ('ceo', 'realan', 'znak', 'logicki', 'nabrajanje', 'pok')
CELI = [(PROSTI[i], PROSTI[i].min, PROSTI[i].max) for i in ('природан8', 'цео8', 'природан16', 'цео16', 'цео', 'природан', 'цео64', 'природан64')]
# Почеци имена C функција које заглавља сигурно већ декларишу.
IZ_ZAGLAVLJA = ('HAL_', 'LL_', 'NVIC_', 'SCB_', 'SysTick_', '__', 'BSP_')


class Deklaracije:
    # ---- симболи ----

    def dodaj(self, s, n=None):
        o = self.opseg
        stari = o.imena.get(s.ime)
        if stari is not None:
            self.greska(n or s, '„%s“ је већ декларисано.' % s.pisano)
        if s.cpp in o.cpp and s.vrsta != 'oznaka':
            self.greska(n or s, '„%s“ и „%s“ би у C++-у имали исто име.' % (s.pisano, o.cpp[s.cpp].pisano))
        if n is not None and getattr(n, 'cpp', False) and s.cpp in ZAUZETO:
            self.greska(n, '„%s“ је реч језика C++ и не може да буде име.' % s.pisano)
        o.imena[s.ime] = s
        o.cpp[s.cpp] = s
        return s

    def mozda(self, simboli):
        """Ознака места на које иде [[maybe_unused]] ако се ништа од овога не користи."""
        self.upotreba.append(simboli)
        return '\x04%d\x04' % (len(self.upotreba) - 1)

    def isparljiv(self, t):
        if t.v == 'niz':
            n = isparljiv(t)
            n.nad, n.cpp = self.isparljiv(t.nad), None
            n.isti_kao, n.ispar = None, False
            return n
        return t if t.ispar else isparljiv(t)

    # ---- типови ----

    def razresi(self, c, ime=None):
        """Чвор типа → Tip. ime је симбол ако се тип управо декларише."""
        return getattr(self, 't_' + c.v)(c, ime)

    def t_tIme(self, c, ime):
        n = c.naziv
        if c.duzina is not None:
            x = self.vrednost(c.duzina)
            if x.konst is None or not 1 <= x.konst <= 255:
                self.greska(c.duzina, 'Дужина ниске је константа од 1 до 255.')
            return Tip('niska', 'ниска[%d]' % x.konst, duzina=x.konst, max=x.konst, max_kod=x.kod, kod_ns=self.ns)
        s, o = self.nadji(n.ime)
        if s is None:
            if n.cpp:
                self.cpp_imena.add(n.ime)
                return Tip('cpp', n.ime, cpp=n.ime)
            if n.ime in PROSTI:
                return PROSTI[n.ime]
            if n.ime in self.najave:
                self.greska(n, 'Тип „%s“ је декларисан тек касније. Премести га изнад.' % n.pisano)
            self.nepoznato(n)
        if s.vrsta == 'modul':
            self.greska(n, '„%s“ је модул, а не тип.' % n.pisano)
        if s.vrsta != 'tip':
            self.greska(n, '„%s“ није тип.' % n.pisano)
        s.koriscen = True
        return s.tip

    def t_tIsparljiv(self, c, ime):
        return self.isparljiv(self.razresi(c.tip))

    def t_tPokazivac(self, c, ime):
        n = c.na.naziv
        if c.na.duzina is None and not n.cpp:
            if n.ime in self.najave and n.ime not in self.opseg.imena:
                return Tip('pok', None, nad=self.najavi(n))
        t = self.razresi(c.na)
        return Tip('pok', None, nad=t)

    def najavi(self, n):
        """Показивач на слог или класу која тек долази: struct t;"""
        d = self.najave[n.ime]
        if d.tip.v not in ('tSlog', 'tKlasa'):
            self.greska(n, 'Тип „%s“ је декларисан тек касније. Премести га изнад.' % n.pisano)
        s = novi_simbol('tip', d.naziv)
        s.tip = Tip('slog' if d.tip.v == 'tSlog' else 'klasa', d.naziv.pisano, potpun=False, cpp=s.cpp, ns=self.ns_ovde())
        s.najava = True
        self.dodaj(s, d.naziv)
        self.pred.append(('%s %s;' % ('struct' if s.tip.v == 'slog' else 'class', s.cpp), d.od))
        return s.tip

    def ns_ovde(self):
        return self.ns if self.nivo == 0 else None

    def potpun(self, t, c):
        k = pravi(t)
        if not k.potpun:
            self.greska(c, 'Тип „%s“ овде још није готов. Користи показивач ^%s или премести декларацију.' % (opis(t), opis(t)))
        if k.v == 'otvoren':
            self.greska(c, 'Низ без граница може само у параметру потпрограма.')
        return t

    def t_tNiz(self, c, ime):
        if c.opsezi is None:
            return Tip('otvoren', None, nad=self.potpun(self.razresi(c.tip), c.tip), samo_cita=True)
        el = self.potpun(self.razresi(c.tip), c.tip)
        for o in reversed(c.opsezi):
            i = self.razresi(o)
            if pravi(i).v not in RED and pravi(i).v != 'cpp':
                self.greska(o, 'Границе низа су цели бројеви, знакови или набрајање.')
            if i.min is not None and i.max is not None and i.max - i.min >= 1 << 20:
                self.greska(o, 'Низ је превелик за микроконтролер.')
            el = Tip('niz', None, nad=el, indeks=i, min=i.min, max=i.max, min_kod=i.min_kod, max_kod=i.max_kod, kod_ns=i.kod_ns)
        return el

    def t_tSkup(self, c, ime):
        t = self.razresi(c.tip)
        if pravi(t).v not in RED:
            self.greska(c.tip, 'Скуп може да буде од набрајања, опсега, знакова или бајтова.')
        if t.min is not None and t.max is not None and t.max - t.min >= 256:
            self.greska(c.tip, 'Скуп има највише 256 вредности. Сузи га опсегом, на пример 0..100.')
        return Tip('skup', None, nad=t, min=t.min, max=t.max, min_kod=t.min_kod, max_kod=t.max_kod, kod_ns=t.kod_ns)

    def t_tOpseg(self, c, ime):
        a, b = self.kao_znak(self.vrednost(c.a)), self.kao_znak(self.vrednost(c.b))
        for x, e in ((a, c.a), (b, c.b)):
            if pravi(x.tip).v not in RED + ('cpp',):
                self.greska(e, 'Граница опсега мора да буде цео број, знак или набрајање, а ово је %s.' % opis(x.tip))
            if not x.stalno:
                self.greska(e, 'Граница опсега мора да буде константа.')
        ta, tb = pravi(a.tip), pravi(b.tip)
        if ta.v != tb.v and 'cpp' not in (ta.v, tb.v) or (ta.v == 'nabrajanje' and ta is not tb):
            self.greska(c, 'Границе опсега нису истог типа.')
        if a.konst is not None and b.konst is not None and a.konst > b.konst:
            self.greska(c, 'Доња граница (%d) је већа од горње (%d).' % (a.konst, b.konst))
        g = dict(min=a.konst, max=b.konst, min_kod=a.kod, max_kod=b.kod, kod_ns=self.ns)
        if ta.v == 'nabrajanje':
            t = Tip('nabrajanje', ta.ime, **g)
            t.isti_kao, t.polja, t.ns, t.cpp = ta, ta.polja, ta.ns, ta.cpp
            return t
        if ta.v in ('znak', 'logicki'):
            return Tip(ta.v, None if ta.v == 'znak' else ta.ime, podloga=ta.podloga, bita=ta.bita, znak=False, **g)
        osnova = CEO
        if a.konst is not None and b.konst is not None:
            for t, d, u in CELI:
                if d <= a.konst and b.konst <= u:
                    osnova = t
                    break
        return Tip('ceo', None, podloga=osnova.podloga, bita=osnova.bita, znak=osnova.znak, **g)

    def t_tNabrajanje(self, c, ime):
        t = Tip('nabrajanje', ime.pisano if ime else 'набрајање', cpp=ime.cpp if ime else self.novo_ime('nabrajanje'), ns=self.ns_ovde())
        k, l, min_, max_ = 0, [], None, None
        for n in c.vrednosti:
            kod = ''
            if n.vrednost is not None:
                x = self.vrednost(n.vrednost)
                if x.konst is None or pravi(x.tip).v != 'ceo':
                    self.greska(n.vrednost, 'Вредност набрајања мора да буде целобројна константа.')
                k, kod = x.konst, ' = ' + x.kod
            s = novi_simbol('vrednost', n, t, vrednost=k, ns=self.ns_ovde(), nivo=self.nivo)
            self.dodaj(s, n)
            t.polja.append(s)
            l.append(s.cpp + kod)
            min_, max_ = k if min_ is None else min(min_, k), k if max_ is None else max(max_, k)
            k += 1
        t.min, t.max = min_, max_
        self.pred += self.prelomi('enum %s { ' % t.cpp, l, ' };', c.od)
        return t

    def prelomi(self, glava, delovi, kraj, od):
        """Дугачак списак у више редова."""
        red = glava + ', '.join(delovi) + kraj
        if len(red) <= SIRINA:
            return [(red, od)]
        izlaz, red = [(glava.rstrip(), od)], ''
        for i in range(len(delovi)):
            d = delovi[i] + (',' if i < len(delovi) - 1 else '')
            if red and len(red) + len(d) + 5 > SIRINA:
                izlaz.append(('    ' + red, od))
                red = ''
            red += (' ' if red else '') + d
        izlaz.append(('    ' + red, od))
        izlaz.append((kraj.strip(), od))
        return izlaz

    def t_tPotprogram(self, c, ime):
        param = self.parametri_od(c.param)
        vraca = self.razresi(c.vraca) if c.vraca else None
        cpp = ime.cpp if ime else self.novo_ime('funkcija')
        t = Tip('potprogram', ime.pisano if ime else None, param=param, vraca=vraca, cpp=cpp, ns=self.ns_ovde())
        self.pred.append(('using %s = %s (*)(%s);' % (cpp, self.cpp_tip(vraca) if vraca else 'void', ', '.join([self.tip_parametra(p) for p in param])), c.od))
        return t

    def t_tSlog(self, c, ime):
        t = ime.tip if ime is not None and ime.tip is not None else \
            Tip('slog', ime.pisano if ime else 'слог', cpp=ime.cpp if ime else self.novo_ime('slog'), ns=self.ns_ovde())
        t.potpun = False
        t.pakovano = c.pakovano
        l, vidjeno = [], {}
        stari = self.sukob
        self.sukob = set([u_cpp_ime(n.ime) if not n.cpp else n.ime for p in c.polja for n in p.imena])
        for p in c.polja:
            l += self.polje(p, t, vidjeno, t.polja, '')
        self.sukob = stari
        t.potpun = True
        self.pred.append(('struct %s%s {' % ('__attribute__((packed)) ' if c.pakovano else '', t.cpp), c.od))
        self.pred += uvuci(l)
        self.pred.append(('};', c.do))
        return t

    def polje(self, p, t, vidjeno, polja, prazno, vidljivost='јавно'):
        tp = self.potpun(self.razresi(p.tip), p.tip)
        self.proveri_apstraktnu(tp, p.tip)
        novi = []
        for n in p.imena:
            if n.ime in vidjeno:
                self.greska(n, '„%s“ је већ декларисано.' % n.pisano)
            s = novi_simbol('polje', n, tp, vlasnik=t, vidljivost=vidljivost)
            vidjeno[n.ime] = s
            polja.append(s)
            novi.append(s)
        pocetak = prazno
        if p.adresa is not None:
            self.greska(p.adresa, 'Поље не може да има апсолутну адресу.')
        if p.vrednost is not None:
            pocetak = ' = ' + self.pocetna(p.vrednost, tp, p)
        return self.pre(p.od) + self.sa_komentarom(self.deklarisi(' '.join(p.uputstva or []), tp, novi, pocetak, p.od), p.do)

    def deklarisi(self, ispred, t, simboli, pocetak, od):
        """tip a{}, b{}; а за показиваче сваки у свом реду, јер звездица припада само првом имену."""
        kod = self.cpp_tip(t)
        ispred = ispred + ' ' if ispred and not ispred.endswith('\x04') else ispred
        if kod.endswith('*') and len(simboli) > 1:
            return [('%s%s %s%s;' % (ispred, kod, s.cpp, pocetak), od) for s in simboli]
        l = '%s%s %s;' % (ispred, kod, ', '.join([s.cpp + pocetak for s in simboli]))
        return [(r, od) for r in l.split('\n')]

    # ---- почетне вредности ----

    def pocetna(self, e, t, c):
        k = pravi(t)
        if k.v == 'klasa':
            self.greska(e, 'Објекат нема почетну вредност. Позови му конструктор у програму.')
        return u_float(self.vrednost_u(e, t))

    def vrednost_u(self, e, t):
        k = pravi(t)
        if e.v == 'slogVrednost':
            if k.v == 'cpp':
                self.greska(e, 'Почетна вредност за C++ тип не може да се зада овако. Додели поља у програму.')
            if k.v != 'slog':
                self.greska(e, 'Овде треба „%s“, а ово је вредност слога.' % opis(t))
            dato = {}
            for n, v in e.polja:
                p = [p for p in k.polja if p.ime == n.ime]
                if not p:
                    self.greska(n, 'Слог „%s“ нема поље „%s“.' % (opis(t), n.pisano))
                if n.ime in dato:
                    self.greska(n, 'Поље „%s“ је наведено два пута.' % n.pisano)
                dato[n.ime] = self.vrednost_u(v, p[0].tip)
            return '{%s}' % ', '.join([dato.get(p.ime, '{}') for p in k.polja])
        if e.v == 'nizVrednost' or (k.v == 'niz' and e.v == 'zagrade'):
            if k.v != 'niz':
                self.greska(e, 'Овде треба „%s“, а ово је списак вредности.' % opis(t))
            el = e.elementi if e.v == 'nizVrednost' else [e.a]
            if k.min is not None and k.max is not None and len(el) != k.max - k.min + 1:
                self.greska(e, 'Низ има %d места, а дато је %d вредности.' % (k.max - k.min + 1, len(el)))
            l = [self.vrednost_u(x, k.nad) for x in el]
            if pravi(k.nad).v in ('slog', 'niz') and len(l) * (len(l[0]) + 2) > 60:
                return '{{\n    ' + ',\n    '.join([x.replace('\n', '\n    ') for x in l]) + '}}'
            redovi, red = [], ''
            for i in range(len(l)):
                d = l[i] + (', ' if i < len(l) - 1 else '')
                if len(red) + len(d) > SIRINA - 8:
                    redovi.append(red.rstrip())
                    red = ''
                red += d
            redovi.append(red)
            return '{{' + ('\n    ' if len(redovi) > 1 else '') + '\n    '.join(redovi) + '}}'
        while e.v == 'zagrade':
            e = e.a
        x = self.vrednost(e, t)
        if not x.stalno:
            self.greska(e, 'Почетна вредност мора да буде константа. Ово додели у програму.')
        if k.v == 'niz' and pravi(k.nad).v == 'znak' and x.lit is not None:
            if k.max is not None and k.min is not None and len(x.lit) != k.max - k.min + 1:
                self.greska(e, 'Низ има %d места, а текст %d знакова.' % (k.max - k.min + 1, len(x.lit)))
            return '{{%s}}' % ', '.join([self.kao_znak(Izr('u"', TEKST, lit=z)).kod for z in x.lit])
        return self.prilagodi(x, t, e, True)

    # ---- списак декларација ----

    def sve_deklaracije(self, lista, van=(), brojaci=()):
        """Преводи одељке редом. van и brojaci описују које променљиве су само бројачи петљи."""
        stare = self.najave
        self.najave = {}
        for d in lista:
            if d.v == 'tip' and not (d.tip.v == 'tKlasa' and d.tip.unapred):
                self.najave[d.naziv.ime] = d
        izlaz = []
        for d in lista:
            self.mesto = d.od
            stari_pred = self.pred
            self.pred = []
            pre = self.pre(d.od)
            try:
                if d.v == 'prom':
                    l = self.d_prom(d, van, brojaci)
                else:
                    l = getattr(self, 'd_' + d.v)(d)
            except Greska as g:
                self.zabelezi_gresku(g)
                l = []
                self.spasi(d)
            if d.v == 'potprogram' and self.nivo == 0 and l and izlaz and izlaz[-1][0]:
                izlaz.append(('', d.od))
            elif izlaz and self.nivo == 0 and self.vrsta_pre not in (None, d.v) and izlaz[-1][0]:
                izlaz.append(('', d.od))
            if l or self.pred:
                self.vrsta_pre = d.v
            izlaz += pre + self.sa_komentarom(self.pred + l, d.do)
            self.pred = stari_pred
        self.najave = stare
        return izlaz

    def spasi(self, d):
        """После грешке у декларацији имена ипак постоје, да се не нижу лажне грешке."""
        for n in getattr(d, 'imena', None) or [getattr(d, 'naziv', None)]:
            if n is not None and n.ime not in self.opseg.imena and not getattr(d, 'vlasnik', None):
                v = 'tip' if d.v == 'tip' else 'prom'
                self.opseg.imena[n.ime] = novi_simbol(v, n, CPP)

    def d_oznake(self, d):
        for n in d.imena:
            if n.ime in self.oznake:
                self.greska(n, 'Ознака „%s“ је већ најављена.' % n.pisano)
            s = novi_simbol('oznaka', n)
            s.potpuna, s.skokovi = False, []
            self.oznake[n.ime] = s
        return []

    def proveri_oznake(self):
        for s in self.oznake.values():
            if s.skokovi and not s.potpuna:
                self.zabelezi(s.skokovi[0], 'Ознака „%s“ не стоји нигде у овом телу.' % s.pisano)

    def d_konst(self, d):
        n = d.naziv
        t = self.potpun(self.razresi(d.tip), d.tip) if d.tip else None
        s = novi_simbol('konst', n, t, ns=self.ns_ovde(), nivo=self.nivo)
        if t is None:
            e = d.vrednost
            if e.v in ('slogVrednost', 'nizVrednost'):
                self.greska(d.vrednost, 'Уз ову константу напиши и тип: %s: ТТип = …' % n.pisano)
            while e.v == 'zagrade':
                e = e.a
            x = self.vrednost(e)
            if not x.stalno:
                self.greska(e, 'Вредност константе мора да буде позната при превођењу.')
            if x.elementi is not None:
                self.greska(e, 'Уз скуп напиши и тип: %s: ТСкуп = …' % n.pisano)
            if x.lit is not None and len(x.lit) == 1:
                x = self.kao_znak(x)
            t = x.tip if x.tip.ispar is False else pravi(x.tip)
            s.vrednost, s.lit = x.konst, x.lit
            if t.v == 'ceo' and x.konst is not None:
                t = CEO if CEO.min <= x.konst <= CEO.max else PRIRODAN if 0 <= x.konst <= PRIRODAN.max else self.najmanji64(x.konst)
            s.tip = t
            kod = u_float(x.kod) if t is not PROSTI['реалан64'] else x.kod
        else:
            kod = self.pocetna(d.vrednost, t, d)
            if t.v in RED:
                e = d.vrednost
                x = self.kao_znak(self.vrednost(e))
                s.vrednost = x.konst
        self.dodaj(s, n)
        cpp = self.sadrzi_cpp(d.vrednost)
        v = pravi(t).v
        mozda = self.mozda([s]) if self.nivo else ''
        if v == 'cpp':
            ispred = 'static const auto %s'
        elif v == 'tekst':
            ispred = 'constexpr const char16_t* %s'
        elif v in ('pok', 'potprogram'):
            ispred = 'static %s const %%s' % self.cpp_tip(t)
        elif cpp:
            ispred = 'static const %s %%s' % self.cpp_tip(t)
        else:
            ispred = '%sconstexpr %s %%s' % ('static ' if self.nivo and v in ('niz', 'slog', 'niska', 'skup') else '', self.cpp_tip(t))
        return [(r, d.od) for r in ('%s%s = %s;' % (mozda, ispred % s.cpp, kod)).split('\n')]

    def najmanji64(self, k):
        return PROSTI['цео64'] if k <= PROSTI['цео64'].max else PROSTI['природан64']

    def sadrzi_cpp(self, c):
        from .naredbe import deca
        if isinstance(c, (list, tuple)):
            for x in c:
                if (isinstance(x, (list, tuple)) or hasattr(x, '__dict__')) and self.sadrzi_cpp(x):
                    return True
            return False
        if getattr(c, 'v', None) == 'ime':
            s, o = self.nadji(c.ime)
            return c.cpp and s is None or (s is not None and s.vrsta == 'konst' and pravi(s.tip).v == 'cpp')
        for x in deca(c):
            if self.sadrzi_cpp(x):
                return True
        return False

    def d_tip(self, d):
        n, c = d.naziv, d.tip
        if c.v == 'tKlasa' and c.unapred:
            if n.ime in self.opseg.imena:
                return []
            if n.ime not in self.najave:
                self.greska(n, 'Класа „%s“ је најављена, а нигде није декларисана.' % n.pisano)
            self.najavi(n)
            return []
        s = self.opseg.imena.get(n.ime)
        if s is not None and s.vrsta == 'tip' and getattr(s, 'najava', False):
            s.najava = False
        else:
            s = None
        if c.v == 'tKlasa':
            return self.klasa_dekl(d, s)
        if c.v in ('tSlog', 'tNabrajanje', 'tPotprogram'):
            if s is None:
                s = novi_simbol('tip', n, None, ns=self.ns_ovde(), nivo=self.nivo)
                if c.v == 'tSlog':
                    s.tip = Tip('slog', n.pisano, cpp=s.cpp, ns=self.ns_ovde(), potpun=False)
                    self.dodaj(s, n)
                    s.tip = self.razresi(c, s)
                    return []
                s.tip = self.razresi(c, s)
                self.dodaj(s, n)
            else:
                self.razresi(c, s)
            return []
        t = self.razresi(c)
        s = novi_simbol('tip', n, t, ns=self.ns_ovde(), nivo=self.nivo)
        kod = self.cpp_tip(t)
        if c.v != 'tIme' or c.duzina is not None:
            t.ime = n.pisano
            if c.v != 'tIsparljiv':
                t.cpp, t.ns = s.cpp, self.ns_ovde()
        self.dodaj(s, n)
        return [('using %s = %s;' % (s.cpp, kod), d.od)]

    def d_prom(self, d, van, brojaci):
        t = self.razresi(d.tip)
        if pravi(t).v == 'otvoren':
            self.greska(d.tip, 'Овај низ мора да има границе, на пример низ[1..10] од цео.')
        self.potpun(t, d.tip)
        self.proveri_apstraktnu(t, d.tip)
        novi = []
        for n in d.imena:
            s = novi_simbol('prom', n, t, ns=self.ns_ovde(), nivo=self.nivo)
            s.van_petlje = not (n.ime in brojaci and n.ime not in van) or d.vrednost is not None or d.adresa is not None or t.ispar or \
                (pravi(t).v not in RED and pravi(t).v not in ('niska', 'slog', 'realan', 'pok'))
            self.dodaj(s, n)
            if s.van_petlje:
                novi.append(s)
        if not novi:
            return []
        uputstva = ' '.join(d.uputstva or [])
        javno = self.nivo == 0 and self.u_interfejsu
        static = 'static ' if self.nivo == 0 and not javno else ''
        ispred = self.mozda(novi) if not javno else ''
        ispred += uputstva + (' ' if uputstva else '') + static
        if d.adresa is not None:
            return self.apsolutno(d, t, novi, ispred)
        kod = '{}'
        if d.vrednost is not None:
            kod = ' = ' + self.pocetna(d.vrednost, t, d)
        if javno:
            self.odlozeno += self.deklarisi(ispred.strip(), t, novi, kod, d.od)
            return self.deklarisi('extern', t, novi, '', d.od)
        return self.deklarisi(ispred.strip(), t, novi, kod, d.od)

    def apsolutno(self, d, t, novi, ispred):
        if len(novi) > 1:
            self.greska(d, 'Само једна променљива може да стоји на једној адреси.')
        if d.vrednost is not None:
            self.greska(d.vrednost, 'Променљива на задатој адреси нема почетну вредност.')
        x = self.vrednost(d.adresa)
        v = pravi(x.tip).v
        kod = self.cpp_tip(t)
        if x.lv:
            if pravi(t).v in PROSTE_VRSTE and not isti(t, x.tip):
                # Иста меморија гледана као други тип: без may_alias преводилац сме да претпостави да се не мења.
                ime = self.novo_ime('pogled')
                return [('using %s = %s __attribute__((may_alias));' % (ime, kod), d.od),
                        ('%s%s& %s = reinterpret_cast<%s&>(%s);' % (ispred, ime, novi[0].cpp, ime, x.kod), d.od)]
            kod = 'reinterpret_cast<%s&>(%s)' % (kod, x.kod)
        elif v == 'ceo':
            if x.konst is not None and x.kod[-1:] not in 'uLf' or x.kod[:2] == '0x' and x.kod[-1:] != 'u':
                x.kod += 'u'
            kod = '*reinterpret_cast<%s*>(%s)' % (kod, x.kod)
        elif v == 'cpp':
            kod = '*reinterpret_cast<%s*>(%s)' % (kod, x.kod)
        else:
            self.greska(d.adresa, 'После „апсолутно“ иде адреса или друга променљива.')
        return [('%s%s& %s = %s;' % (ispred, self.cpp_tip(t), novi[0].cpp, kod), d.od)]

    # ---- параметри ----

    def parametri_od(self, lista):
        param = []
        for p in lista:
            t = self.razresi(p.tip)
            k = pravi(t)
            if k.v == 'otvoren':
                k.samo_cita = p.prenos != 'променљива'
            elif p.prenos is None:
                self.potpun(t, p.tip)
                self.proveri_apstraktnu(t, p.tip)
            podr = None
            if p.vrednost is not None:
                if p.prenos == 'променљива':
                    self.greska(p.vrednost, 'Параметар „променљива“ не може да има подразумевану вредност.')
                podr = u_float(self.vrednost_u(p.vrednost, t))
            elif param and param[-1].podrazumevano is not None:
                self.greska(p, 'После параметра са подразумеваном вредношћу и остали морају да је имају.')
            for n in p.imena:
                q = Param(p.prenos, t, n.pisano, podr)
                q.n = n
                param.append(q)
        return param

    def tip_parametra(self, p):
        kod, v = self.cpp_tip(p.tip), pravi(p.tip).v
        if p.prenos == 'променљива' and v != 'otvoren':
            return kod + '&'
        if p.prenos == 'конст':
            if v == 'klasa':
                return kod + '&'
            if v in ('slog', 'niska', 'niz', 'skup'):
                return 'const %s&' % kod
        return kod

    def zaglavlje_param(self, param, podrazumevano, simboli=None):
        l = []
        for i in range(len(param)):
            p = param[i]
            k = '%s%s %s' % (self.mozda([simboli[i]]) if simboli else '', self.tip_parametra(p), u_cpp_ime(p.n.ime) if not p.n.cpp else p.n.ime)
            if podrazumevano and p.podrazumevano is not None:
                k += ' = ' + p.podrazumevano
            l.append(k)
        return ', '.join(l)

    # ---- потпрограми ----

    def napravi_podr(self, d):
        p = Potprogram()
        p.vrsta = d.vrsta
        p.param = self.parametri_od(d.param)
        p.vraca = self.razresi(d.vraca) if d.vraca else None
        if p.vraca is not None:
            self.potpun(p.vraca, d.vraca)
        for ime, arg in d.dir:
            if ime in p.direktive:
                self.greska(d, '„%s“ је наведено два пута.' % ime)
            p.direktive[ime] = arg
        return p

    def isti_potpis(self, a, b):
        return isti(Tip('potprogram', None, param=a.param, vraca=a.vraca), Tip('potprogram', None, param=b.param, vraca=b.vraca))

    def d_potprogram(self, d):
        if d.vlasnik is not None:
            return self.telo_metode(d)
        n = d.naziv
        dir_ = [x[0] for x in d.dir]
        for x in dir_:
            if x in ('виртуелна', 'преклопљена', 'апстрактна', 'статичка'):
                self.greska(d, '„%s“ иде само уз методу у класи.' % x)
        if d.vrsta in ('конструктор', 'деструктор'):
            self.greska(n, '%s припада класи: пише се ТКласа.%s.' % ('Конструктор' if d.vrsta == 'конструктор' else 'Деструктор', n.pisano))
        if d.vrsta == 'оператор':
            return self.operator_dekl(d)
        stari = self.opseg.imena.get(n.ime)
        if stari is not None and stari.vrsta == 'potprogram' and stari.podr.najavljen and not stari.podr.ima_telo and d.telo is not None:
            s = stari
            if d.param or d.vraca is not None or not s.podr.param:
                novi = self.napravi_podr(d)
                if not self.isti_potpis(novi, s.podr):
                    self.greska(n, 'Параметри се не слажу са најавом потпрограма „%s“.' % n.pisano)
                for i in range(len(novi.param)):
                    novi.param[i].podrazumevano = s.podr.param[i].podrazumevano
                param = novi.param
            else:
                param = s.podr.param
            for x in dir_:
                s.podr.direktive[x] = dict(d.dir)[x]
            s.podr.ima_telo = True
            return self.telo_potprograma(d, s, param, False)
        p = self.napravi_podr(d)
        s = novi_simbol('potprogram', n, None, podr=p, ns=self.ns_ovde(), nivo=self.nivo)
        self.dodaj(s, n)
        if 'спољна' in p.direktive:
            return self.spoljna(d, s, p)
        if 'прекид' in p.direktive:
            ime = p.direktive['прекид']
            # Име без „Handler“ је HAL-ова повратна функција, на пример HAL_UART_RxCpltCallback(ruka), и она има параметре.
            if (p.param and ime.endswith('Handler')) or p.vraca is not None or self.nivo or self.u_interfejsu:
                self.greska(d, 'Обрада прекида је процедура без параметара у самом програму.')
            if [z for z in ime if not (z == '_' or '0' <= z <= '9' or 'A' <= z <= 'Z' or 'a' <= z <= 'z')] or not ime:
                self.greska(d, 'Име обраде прекида је као у табели прекида, на пример TIM7_IRQHandler.')
            if d.telo is None:
                self.greska(d, 'Обрада прекида се не најављује, већ се одмах пише.')
            s.cpp, s.ns = ime, None
            self.prekidi.append(ime)
        if d.telo is None:
            p.najavljen = True
            if self.nivo:
                self.greska(d, 'Потпрограм унутар потпрограма не може да се најави.')
            if 'унапред' not in p.direktive and not self.u_interfejsu and not self.spoljni:
                self.greska(d, 'Потпрограм „%s“ нема тело.' % n.pisano)
            self.najavljeni.append(s)
            return [('%s%s %s(%s);' % (self.pre_funkcije(s), self.cpp_tip(p.vraca) if p.vraca else 'void', s.cpp, self.zaglavlje_param(p.param, True)), d.od)]
        p.ima_telo = True
        return self.telo_potprograma(d, s, p.param, True)

    def pre_funkcije(self, s):
        """static, inline или extern "C" испред функције."""
        if 'прекид' in s.podr.direktive:
            return 'extern "C" '
        javna = s.javna = getattr(s, 'javna', False) or self.u_interfejsu
        if javna:
            return ''
        return (self.mozda([s]) if self.nivo == 0 else '') + 'static ' + ('inline ' if 'уметнута' in s.podr.direktive else '')

    def spoljna(self, d, s, p):
        s.cpp, s.ns = p.direktive['спољна'], None
        p.ima_telo = True
        ime = s.cpp
        if not ime:
            self.greska(d, 'Недостаје C++ име.')
        if [1 for h in IZ_ZAGLAVLJA if ime.startswith(h)] or [h for h in self.zaglavlja if h != 'main.h'] or '::' in ime:
            return []
        return [('extern "C" %s %s(%s);' % (self.cpp_tip(p.vraca) if p.vraca else 'void', ime, ', '.join([self.tip_parametra(q) for q in p.param])), d.od)]

    def operator_dekl(self, d):
        n = d.naziv
        op = {'<<': 'помл', '>>': 'помд'}.get(n.ime, n.ime)
        p = self.napravi_podr(d)
        if len(p.param) not in (1, 2) or (len(p.param) == 1 and op not in ('+', '-', 'не')) or (len(p.param) == 2 and op == 'не'):
            self.greska(d, 'Оператор „%s“ има %s.' % (op, 'један параметар' if op == 'не' else 'два параметра'))
        if not [q for q in p.param if pravi(q.tip).v in ('slog', 'klasa', 'niz', 'nabrajanje')]:
            self.greska(d, 'Бар један параметар оператора мора да буде твој тип.')
        for s in self.operatori:
            if s.ime == op and s.ns == self.ns and self.isti_potpis(s.podr, p):
                if s.podr.ima_telo or d.telo is None:
                    self.greska(n, 'Оператор „%s“ за ове типове већ постоји.' % op)
                s.podr.ima_telo = True
                return self.telo_potprograma(d, s, p.param, False)
        s = Simbol('potprogram', op, 'оператор ' + op, None, podr=p, ns=self.ns, nivo=0)
        s.cpp, s.od, s.do = OPERATOR_CPP[op], n.od, n.do
        self.operatori.append(s)
        if self.nivo:
            self.greska(d, 'Оператор не може да буде унутар потпрограма.')
        if d.telo is None:
            p.najavljen = True
            self.najavljeni.append(s)
            return [('%s%s %s(%s);' % (self.pre_funkcije(s), self.cpp_tip(p.vraca), s.cpp, self.zaglavlje_param(p.param, False)), d.od)]
        p.ima_telo = True
        return self.telo_potprograma(d, s, p.param, False)

    def telo_potprograma(self, d, s, param, prva, klasa=None):
        """Функција са телом. prva: ово је прва декларација, па носи подразумеване вредности."""
        stanje = (self.opseg, self.nivo, self.vraca, self.klasa, self.staticka, self.metoda, self.parametri, self.oznake, self.petlje, self.sukob, self.u_interfejsu)
        unutra = self.nivo > 0
        vraca = s.podr.vraca
        brojaci, van = set(), set()
        prebroj([d.telo, [x.vrednost for x in d.dekl if x.v in ('prom', 'konst') and x.vrednost], [x for x in d.dekl if x.v == 'potprogram']], brojaci, van, ())
        if unutra:
            svoja = set()
            prebroj([d], set(), svoja, ())
            s.podr.rekurzivan = s.ime in svoja
        try:
            if klasa is not None:
                self.klasa = klasa
                self.staticka = 'статичка' in s.podr.direktive
                o = Opseg('klasa', self.opseg)
                o.klasa = klasa
                self.opseg = o
                self.sukob = self.imena_clanova(klasa)
            self.metoda = s if klasa is not None else self.metoda
            self.u_interfejsu = False
            self.opseg = Opseg('potprogram', self.opseg)
            simboli = []
            for p in param:
                q = novi_simbol('param', p.n, p.tip, nivo=self.nivo + 1, nepromenljiv=p.prenos == 'конст' and pravi(p.tip).v != 'otvoren')
                self.dodaj(q, p.n)
                simboli.append(q)
            if klasa is None:
                pre = '' if unutra else self.pre_funkcije(s)
            else:
                pre = 'inline ' if 'уметнута' in s.podr.direktive and not getattr(klasa, 'javna', False) else ''
            tip = self.cpp_tip(vraca) if vraca is not None else 'void'
            self.nivo += 1
            self.vraca, self.parametri, self.oznake, self.petlje = vraca, simboli, {}, []
            lista = self.zaglavlje_param(param, prva, simboli)
            veze = []
            if 'прекид' in s.podr.direktive:
                # HAL својим повратним функцијама шаље показивач, а у програму је то обичан параметар „променљива“.
                delovi = lista.split(', ')
                for i in range(len(param)):
                    if param[i].prenos == 'променљива':
                        t, q = self.cpp_tip(param[i].tip), simboli[i]
                        delovi[i] = '%s* %s_p' % (t, q.cpp)
                        veze.append(('%s%s& %s = *%s_p;' % (self.mozda([q]), t, q.cpp, q.cpp), d.od))
                lista = ', '.join(delovi)
            if unutra:
                if s.podr.rekurzivan:
                    lista = 'auto&& %s%s' % (s.cpp, ', ' + lista if lista else '')
                glava = '%sauto %s = [&](%s)%s {' % (self.mozda([s]), s.cpp, lista, ' -> ' + tip if vraca is not None else '')
            else:
                glava = '%s%s %s%s(%s) {' % (pre, tip, klasa.cpp + '::' if klasa is not None else '', s.cpp, lista)
            l = veze + self.sve_deklaracije(d.dekl, van, brojaci)
            if vraca is not None:
                l = [('%s rezultat{};' % self.cpp_tip(pravi(vraca)), d.od)] + l
            l += self.blok(d.telo)
            if vraca is not None:
                l.append(('return rezultat;', d.telo.do))
            self.proveri_oznake()
        finally:
            (self.opseg, self.nivo, self.vraca, self.klasa, self.staticka, self.metoda, self.parametri, self.oznake, self.petlje, self.sukob, self.u_interfejsu) = stanje
        return [(glava, d.od)] + uvuci(l) + [('};' if unutra else '}', d.do)]

    # ---- класе ----

    def imena_clanova(self, t):
        izlaz = set()
        t = pravi(t)
        while t is not None:
            for s in t.clanovi.values():
                izlaz.add(s.cpp)
            t = pravi(t.osnova) if t.osnova else None
        return izlaz

    def nadji_u_osnovi(self, t, ime):
        return self.clan_klase(t.osnova, ime) if t.osnova is not None else None

    def klasa_dekl(self, d, s):
        n, c = d.naziv, d.tip
        if self.nivo:
            self.greska(n, 'Класа се декларише ван потпрограма.')
        if s is None:
            s = novi_simbol('tip', n, None, ns=self.ns)
            s.tip = Tip('klasa', n.pisano, cpp=s.cpp, ns=self.ns, potpun=False)
            self.dodaj(s, n)
        t = s.tip
        t.javna = self.u_interfejsu
        if c.osnova is not None:
            b, o = self.nadji(c.osnova.ime)
            if b is None and not c.osnova.cpp:
                self.nepoznato(c.osnova)
            if b is None or b.vrsta != 'tip' or pravi(b.tip).v != 'klasa':
                self.greska(c.osnova, '„%s“ није класа.' % c.osnova.pisano)
            self.potpun(b.tip, c.osnova)
            b.koriscen = True
            t.osnova = b.tip
        # Прво сва имена, да би типови који се зову исто као чланови били написани пуним именом.
        stari = self.sukob
        self.sukob = set()
        for m in c.clanovi:
            for i in getattr(m, 'imena', None) or [m.naziv]:
                self.sukob.add(i.ime if i.cpp else u_cpp_ime(i.ime))
        l, vidljivost, virtuelna = [], 'приватно', False
        try:
            for m in c.clanovi:
                self.mesto = m.od
                try:
                    if m.v == 'polje':
                        red = self.polje(m, t, t.clanovi, [], '{}', m.vidljivost)
                    elif m.v == 'svojstvo':
                        red = self.pre(m.od) + self.sa_komentarom(self.svojstvo(m, t), m.do)
                    else:
                        red = self.pre(m.od) + self.sa_komentarom(self.metoda_dekl(m, t), m.do)
                        virtuelna = virtuelna or [1 for x in m.dir if x[0] in ('виртуелна', 'апстрактна')]
                except Greska as g:
                    self.zabelezi_gresku(g)
                    for i in getattr(m, 'imena', None) or [m.naziv]:
                        if i.ime not in t.clanovi:
                            t.clanovi[i.ime] = novi_simbol('polje', i, CPP, vlasnik=t)
                    continue
                if m.vidljivost != vidljivost:
                    vidljivost = m.vidljivost
                    l.append(({'јавно': 'public:', 'приватно': 'private:', 'заштићено': 'protected:'}[vidljivost], m.od))
                l += uvuci(red)
        finally:
            self.sukob = stari
        t.potpun = True
        if virtuelna and not self.ima_virtuelnu(t.osnova):
            l = [('public:', d.od), ('    virtual ~%s() = default;' % t.cpp, d.od)] + ([('private:', d.od)] if l and l[0][0] != 'public:' else []) + \
                (l if not l or l[0][0] != 'public:' else l[1:])
        t.virtuelna = bool(virtuelna)
        self.klase.append(t)
        return [('class %s%s {' % (t.cpp, ' : public ' + self.cpp_tip(t.osnova) if t.osnova else ''), d.od)] + l + [('};', d.do)]

    def ima_virtuelnu(self, t):
        while t is not None:
            t = pravi(t)
            for s in t.clanovi.values():
                if s.vrsta == 'metoda' and 'виртуелна' in s.podr.direktive or s.vrsta == 'metoda' and 'апстрактна' in s.podr.direktive:
                    return True
            t = t.osnova
        return False

    def metoda_dekl(self, m, t):
        n = m.naziv
        if m.vrsta == 'оператор':
            self.greska(m, 'Оператор се декларише ван класе.')
        if n.ime in t.clanovi:
            self.greska(n, '„%s“ је већ декларисано.' % n.pisano)
        p = self.napravi_podr(m)
        dr = p.direktive
        for x in dr:
            if x in ('унапред', 'спољна', 'прекид'):
                self.greska(m, '„%s“ не иде уз методу.' % x)
        if 'апстрактна' in dr and 'виртуелна' not in dr and 'преклопљена' not in dr:
            dr['виртуелна'] = None
        if 'статичка' in dr and ('виртуелна' in dr or 'преклопљена' in dr):
            self.greska(m, 'Статичка метода не може да буде виртуелна.')
        b = self.nadji_u_osnovi(t, n.ime)
        if b is not None and b.vrsta == 'metoda':
            virt = 'виртуелна' in b.podr.direktive or 'преклопљена' in b.podr.direktive
            if 'преклопљена' in dr:
                if not virt:
                    self.greska(n, 'Метода „%s“ у основној класи није виртуелна, па не може да се преклопи.' % n.pisano)
                if not self.isti_potpis(p, b.podr):
                    self.greska(n, 'Параметри или резултат методе „%s“ се не слажу са основном класом.' % n.pisano)
            elif virt:
                self.greska(n, 'Метода „%s“ је у основној класи виртуелна. Додај „преклопљена;“.' % n.pisano)
        elif 'преклопљена' in dr:
            self.greska(n, 'Основна класа нема методу „%s“, па нема шта да се преклопи.' % n.pisano)
        s = novi_simbol('metoda', n, None, podr=p, vlasnik=t, vidljivost=m.vidljivost)
        t.clanovi[n.ime] = s
        s.cvor = m
        kod = '%s%s %s(%s)%s;' % (
            'static ' if 'статичка' in dr else 'virtual ' if 'виртуелна' in dr and 'преклопљена' not in dr else '',
            self.cpp_tip(p.vraca) if p.vraca else 'void', s.cpp, self.zaglavlje_param(p.param, True),
            (' override' if 'преклопљена' in dr else '') + (' = 0' if 'апстрактна' in dr else ''))
        return [(kod, m.od)]

    def svojstvo(self, m, t):
        n = m.naziv
        if n.ime in t.clanovi:
            self.greska(n, '„%s“ је већ декларисано.' % n.pisano)
        tp = self.razresi(m.tip)
        s = novi_simbol('svojstvo', n, tp, vlasnik=t, vidljivost=m.vidljivost)
        kod = self.cpp_tip(tp)
        l = []
        if m.cita is not None:
            c = self.clan_klase(t, m.cita.ime)
            if c is None:
                self.greska(m.cita, 'Класа „%s“ нема „%s“. Поље или метода морају да буду изнад својства.' % (t.ime, m.cita.pisano))
            if c.vrsta == 'metoda':
                if c.podr.param or c.podr.vraca is None or not isti(c.podr.vraca, tp):
                    self.greska(m.cita, '„%s“ мора да буде функција без параметара која враћа „%s“.' % (c.pisano, opis(tp)))
            elif c.vrsta != 'polje' or not isti(c.tip, tp):
                self.greska(m.cita, '„%s“ није поље типа „%s“.' % (c.pisano, opis(tp)))
            c.koriscen = True
            s.cita = c
            ref = '&' if pravi(tp).v == 'klasa' and c.vrsta == 'polje' else ''
            l.append(('%s%s %s() { return %s; }' % (kod, ref, s.cpp, c.cpp + ('()' if c.vrsta == 'metoda' else '')), m.od))
        if m.pise is not None:
            c = self.clan_klase(t, m.pise.ime)
            if c is None:
                self.greska(m.pise, 'Класа „%s“ нема „%s“. Поље или метода морају да буду изнад својства.' % (t.ime, m.pise.pisano))
            if c.vrsta == 'metoda':
                if len(c.podr.param) != 1 or not isti(c.podr.param[0].tip, tp):
                    self.greska(m.pise, '„%s“ мора да буде процедура са једним параметром типа „%s“.' % (c.pisano, opis(tp)))
                upis = '%s(vrednost_)' % c.cpp
            elif c.vrsta != 'polje' or not isti(c.tip, tp):
                self.greska(m.pise, '„%s“ није поље типа „%s“.' % (c.pisano, opis(tp)))
            else:
                upis = '%s = vrednost_' % c.cpp
            c.koriscen = True
            s.pise = c
            l.append(('void %s(%s vrednost_) { %s; }' % (s.cpp, self.tip_parametra(Param('конст', tp)), upis), m.od))
        t.clanovi[n.ime] = s
        return l

    def telo_metode(self, d):
        v, n = d.vlasnik, d.naziv
        s, o = self.nadji(v.ime)
        if s is None:
            self.nepoznato(v)
        t = pravi(s.tip) if s.vrsta == 'tip' else None
        if t is None or t.v != 'klasa':
            self.greska(v, '„%s“ није класа.' % v.pisano)
        if t.ns != self.ns:
            self.greska(v, 'Класа „%s“ је из другог модула, па јој се овде не могу писати методе.' % v.pisano)
        m = t.clanovi.get(n.ime)
        if m is None or m.vrsta != 'metoda':
            self.greska(n, 'Класа „%s“ нема најављену методу „%s“.' % (v.pisano, n.pisano))
        if m.podr.ima_telo:
            self.greska(n, 'Метода „%s.%s“ већ има тело.' % (v.pisano, n.pisano))
        if 'апстрактна' in m.podr.direktive:
            self.greska(n, 'Метода „%s“ је апстрактна, па нема тело.' % n.pisano)
        m.podr.ima_telo = True
        if m.podr.vrsta != d.vrsta:
            self.greska(n, 'У класи је „%s“ %s, а овде %s.' % (n.pisano, m.podr.vrsta, d.vrsta))
        param = m.podr.param
        if d.param or not param:
            novi = self.napravi_podr(d)
            if not self.isti_potpis(novi, m.podr):
                self.greska(n, 'Параметри или резултат се не слажу са најавом у класи „%s“.' % v.pisano)
            param = novi.param
        elif d.dir and [x for x in d.dir if x[0] == 'уметнута']:
            m.podr.direktive['уметнута'] = None
        return self.telo_potprograma(d, m, param, False, t)

    def apstraktne(self, t):
        """Апстрактне методе које нико није преклопио."""
        t, vidjeno, l = pravi(t), set(), []
        while t is not None:
            for s in t.clanovi.values():
                if s.vrsta == 'metoda' and s.ime not in vidjeno:
                    vidjeno.add(s.ime)
                    if 'апстрактна' in s.podr.direktive:
                        l.append(s.pisano)
            t = pravi(t.osnova) if t.osnova else None
        return l

    def proveri_apstraktnu(self, t, c):
        t = pravi(t)
        while t.v == 'niz':
            t = pravi(t.nad)
        if t.v == 'klasa':
            l = self.apstraktne(t)
            if l:
                self.greska(c, 'Класа „%s“ је апстрактна, па не може да има објекат. Нема тело: %s.' % (opis(t), ', '.join(l)))

    def proveri_tela(self):
        """На крају датотеке: све што је најављено мора да има и тело."""
        for s in self.najavljeni:
            if not s.podr.ima_telo:
                self.zabelezi(s, 'Потпрограм „%s“ је најављен, а нема тело.' % s.pisano)
        for t in self.klase:
            for s in t.clanovi.values():
                if s.vrsta == 'metoda' and not s.podr.ima_telo and 'апстрактна' not in s.podr.direktive:
                    self.zabelezi(s, 'Метода „%s.%s“ нема тело.' % (t.ime, s.pisano))

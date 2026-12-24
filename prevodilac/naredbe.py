"""Наредбе → редови C++ кода. Ред је пар (текст, место у програму)."""
from .izrazi import Izr, u_float, u_zagradi, opis, navodnici, P_IME, P_SAB
from .slova import malo, je_slovo, je_cifra, je_cirilica, u_cpp_ime
from .tipovi import Tip, pravi, isti, Opseg, CEO, CEO64, ZNAK, PRAZNO, RED

PROSTE = ('dodela', 'pozivNaredba', 'prekini', 'nastavi', 'izadji', 'skoci')
SIRINA = 100


def uvuci(l):
    return [('    ' + t if t else t, o) for t, o in l]


def reci_iz(tekst):
    """Ћирилична имена у C++ коду, ван наводника и коментара: (почетак, крај)."""
    n, i = len(tekst), 0
    z = list(tekst)
    while i < n:
        c = z[i]
        if c == '/' and i + 1 < n and z[i + 1] == '/':
            while i < n and z[i] != '\n':
                i += 1
        elif c == '/' and i + 1 < n and z[i + 1] == '*':
            i += 2
            while i < n and not (z[i] == '*' and i + 1 < n and z[i + 1] == '/'):
                i += 1
            i += 2
        elif c == '"' or c == "'":
            i += 1
            while i < n and z[i] != c and z[i] != '\n':
                i += 2 if z[i] == '\\' else 1
            i += 1
        elif je_slovo(c):
            p = i
            while i < n and (je_slovo(z[i]) or je_cifra(z[i])):
                i += 1
            if je_cirilica(c) or [1 for k in z[p:i] if je_cirilica(k)]:
                yield p, i
        elif je_cifra(c):
            while i < n and (je_slovo(z[i]) or je_cifra(z[i])):
                i += 1
        else:
            i += 1


def deca(c):
    """Сва поља чвора која су чворови или спискови."""
    for v in c.__dict__.values():
        if isinstance(v, (list, tuple)) or hasattr(v, '__dict__'):
            yield v


def prebroj(c, brojaci, van, aktivni):
    """Дели имена на она која су бројачи петљи и она која се користе и ван својих петљи."""
    if isinstance(c, (list, tuple)):
        for x in c:
            if isinstance(x, (list, tuple)) or hasattr(x, '__dict__'):
                prebroj(x, brojaci, van, aktivni)
        return
    v = getattr(c, 'v', None)
    if v is None:
        return
    if v == 'ime':
        if c.ime not in aktivni:
            van.add(c.ime)
    elif v == 'za' or v == 'zaSvaki':
        brojaci.add(c.prom.ime)
        for x in (c.pocetak, c.granica, c.korak) if v == 'za' else (c.niz,):
            if x is not None:
                prebroj(x, brojaci, van, aktivni)
        prebroj(c.telo, brojaci, van, aktivni + (c.prom.ime,))
    elif v == 'sirovo':
        for p, k in reci_iz(c.sadrzaj):
            r = malo(c.sadrzaj[p:k])
            if r not in aktivni:
                van.add(r)
    elif v == 'clan':
        prebroj(c.a, brojaci, van, aktivni)
    elif v == 'potprogram':
        svoje = set()
        for p in c.param:
            for n in p.imena:
                svoje.add(n.ime)
        for d in c.dekl or []:
            if d.v == 'prom':
                for n in d.imena:
                    svoje.add(n.ime)
            elif d.v != 'oznake':
                svoje.add(d.naziv.ime)
        unutra = set()
        prebroj([c.dekl or [], c.telo, [p.vrednost for p in c.param if p.vrednost]], set(), unutra, ())
        for r in unutra:
            if r not in svoje:
                van.add(r)
    elif v not in ('oznake', 'skoci'):
        for x in deca(c):
            prebroj(x, brojaci, van, aktivni)


class Naredbe:
    def novo_ime(self, osnova):
        k = 1
        while osnova + str(k) in self.zauzeta:
            k += 1
        self.zauzeta.add(osnova + str(k))
        return osnova + str(k)

    # ---- коментари ----

    def pre(self, od):
        """Коментари који стоје непосредно испред места od."""
        l = []
        for k in self.kom_pre.get(od, ()):
            if k[0] not in self.kom_gotovi:
                self.kom_gotovi.add(k[0])
                for red in k[2].split('\n'):
                    red = red.rstrip() if k[3] else red.strip()
                    if red.endswith('\\'):
                        red += '.'
                    if red or k[3]:
                        l.append(('//' + ('' if k[3] else ' ') + red, k[0]))
        return l

    def sa_komentarom(self, l, do):
        """Додаје коментар који стоји у истом реду иза наредбе."""
        k = self.kom_iza.get(self.red(max(do - 1, 0)))
        if l and k and k[0] >= do and k[0] not in self.kom_gotovi:
            self.kom_gotovi.add(k[0])
            tekst = k[2].strip()
            l[-1] = (l[-1][0] + '  // ' + (tekst + '.' if tekst.endswith('\\') else tekst), l[-1][1])
        return l

    # ---- склапање ----

    def naredba(self, n):
        pre = self.pre(n.od)
        try:
            l = getattr(self, 'n_' + n.v)(n)
        except Exception as g:
            if not hasattr(g, 'poruka'):
                raise
            self.zabelezi_gresku(g)
            l = []
        return pre + self.sa_komentarom(l, n.do)

    def zabelezi_gresku(self, g):
        for x in self.greske:
            if x.od == g.od:
                return
        self.greske.append(g)

    def telo(self, n):
        """Тело гране или петље: (редови, да ли стаје у један ред иза услова)."""
        if n.v == 'blok':
            return self.blok(n), False
        l = self.naredba(n)
        return l, n.v in PROSTE and len(l) == 1 and '\n' not in l[0][0]

    def sa_telom(self, glava, n):
        l, kratko = self.telo(n)
        return self.spoji(glava, l, kratko, n.od if n.v == 'prazna' else self.mesto)

    def spoji(self, glava, l, kratko, od):
        if kratko and len(glava) + len(l[0][0]) < SIRINA:
            return [(glava + ' ' + l[0][0], l[0][1])]
        if not l:
            return [(glava + ' {}', od)]
        if l[0][0] == '{' and l[-1][0] == '}' and not [r for r in l[1:-1] if r[0][:1] not in ('', ' ')]:
            return [(glava + ' {', od)] + l[1:]
        return [(glava + ' {', od)] + uvuci(l) + [('}', od)]

    def blok(self, n):
        l = self.sa_komentarom([('', n.od)], n.od + 7) if self.red(n.od) != self.red(n.do) else []
        l = [(l[0][0].strip(), n.od)] if l and l[0][0] else []
        for x in n.naredbe:
            self.mesto = x.od
            l += self.naredba(x)
        return l + self.pre(n.do - 4)

    def red(self, od):
        """Редни број реда у коме је место od (бинарна претрага)."""
        a, b = 0, len(self.poceci)
        while b - a > 1:
            s = (a + b) // 2
            if self.poceci[s] <= od:
                a = s
            else:
                b = s
        return a

    # ---- наредбе ----

    def n_blok(self, n):
        return [('{', n.od)] + uvuci(self.blok(n)) + [('}', n.do)]

    def n_prazna(self, n):
        return []

    def n_dodela(self, n):
        cilj = n.levo
        x = self.vrednost(cilj)
        op = n.op
        t = pravi(x.tip)
        if x.svojstvo:
            s, pristup = x.svojstvo
            if s.pise is None:
                self.greska(cilj, 'Својство „%s“ може само да се чита.' % s.pisano)
            if op == ':=':
                kod = self.za_tip(n.desno, s.tip)
            else:
                if s.cita is None:
                    self.greska(cilj, 'Својство „%s“ може само да се уписује.' % s.pisano)
                kod = self.prilagodi(self.i_binarni_od(op[0], Izr(x.kod, x.tip), n), s.tip, n)
            return [('%s%s(%s);' % (pristup, s.cpp, kod), n.od)]
        if not x.lv:
            self.greska(cilj, x.zasto or 'Лево од „%s“ мора да стоји променљива.' % op)
        if op == ':=':
            return [('%s = %s;' % (x.kod, self.za_tip(n.desno, x.tip)), n.od)]
        op = op[0]
        if t.v in ('ceo', 'realan', 'cpp'):
            d = n.desno
            while d.v == 'zagrade':
                d = d.a
            y = self.vrednost(d)
            if op == '/' and t.v == 'ceo':
                self.greska(n, 'Дељење „/“ даје реалан број, а „%s“ је цео. Напиши := … дел …' % self.isecak(cilj))
            kod = self.prilagodi(y, x.tip if t.v != 'ceo' or pravi(y.tip).v != 'ceo' else CEO64, d)
            if op == '/' and y.konst == 0:
                self.greska(d, 'Дељење нулом.')
            if t.v == 'ceo' and x.tip.ispar and x.prost:
                y.kod = kod
                return [('%s = %s %s %s;' % (x.kod, x.kod, op, u_zagradi(y, 14 if op == '*' else 13)), n.od)]
            return [('%s %s= %s;' % (x.kod, op, kod), n.od)]
        z = self.i_binarni_od(op, x, n)
        kod = self.prilagodi(z, x.tip, n)
        if t.v == 'niska' and op == '+':
            y = self.vrednost(n.desno)
            return [('%s += %s;' % (x.kod, y.kod), n.od)]
        return [('%s = %s;' % (x.kod, kod), n.od)]

    def i_binarni_od(self, op, a, n):
        """Операција из +=, -=, *= и /=, кад је лева страна већ преведена."""
        b = self.vrednost(n.desno)
        class E:
            pass
        e = E()
        e.a, e.b, e.od, e.do = n.levo, n.desno, n.od, n.do
        return self.svoj_operator(op, [a, b], e) or self.racun(op, a, b, e)

    def n_pozivNaredba(self, n):
        e = n.izraz
        x = self.izraz(e)
        if x.tip is not PRAZNO and not x.kod.endswith(')'):
            self.greska(e, 'C++ функција се зове са заградама: %s().' % self.isecak(e) if e.v == 'ime' and e.cpp else 'Ово је вредност, а овде мора да стоји наредба.')
        if x.svojstvo:
            self.greska(e, 'Својство није наредба.')
        if pravi(x.tip).v == 'potprogram':
            x = self.preko_vrednosti(x, self.kao_poziv(e))
        return [(u_float(x.kod) + ';', n.od)]

    def kao_poziv(self, e):
        class E:
            pass
        p = E()
        p.a, p.arg, p.od, p.do = e, [], e.od, e.do
        return p

    def n_ako(self, n):
        grane, inace = [], None
        while True:
            uslov = self.uslov_ili_greska(n.uslov)
            self.mesto = n.od
            grane.append((uslov,) + self.telo(n.onda) + (n.od,))
            if n.inace is not None and n.inace.v == 'ako' and n.inace.od not in self.kom_pre:
                n = n.inace
                continue
            if n.inace is not None:
                self.mesto = n.inace.od
                inace = self.telo(n.inace)
            break
        kratko = not [g for g in grane if not g[2] or len(g[0]) + len(g[1][0][0]) + 11 >= SIRINA] and (inace is None or inace[1])
        l = []
        for i in range(len(grane)):
            uslov, telo, _, od = grane[i]
            glava = ('else ' if i else '') + 'if (%s)' % uslov
            if kratko:
                l.append((glava + ' ' + telo[0][0], telo[0][1]))
            else:
                l.append((('} ' if i else '') + glava + ' {', od))
                l += uvuci(telo)
        if inace is not None:
            if kratko:
                l.append(('else ' + inace[0][0][0], inace[0][0][1]))
            else:
                l.append(('} else {', n.od))
                l += uvuci(inace[0])
        if not kratko:
            l.append(('}', n.od))
        return l

    def uslov_ili_greska(self, e):
        try:
            return self.uslov(e)
        except Exception as g:
            if not hasattr(g, 'poruka'):
                raise
            self.zabelezi_gresku(g)
            return 'true'

    def u_petlji(self, f):
        """Преводи тело петље: у њему „прекини“ и „настави“ имају смисла."""
        staro = self.petlje
        self.petlje = staro + ['petlja']
        try:
            return f()
        finally:
            self.petlje = staro

    def n_dok(self, n):
        self.mesto = n.od
        return self.u_petlji(lambda: self.sa_telom('while (%s)' % self.uslov_ili_greska(n.uslov), n.telo))

    def n_ponavljaj(self, n):
        def telo():
            l = []
            for x in n.naredbe:
                self.mesto = x.od
                l += self.naredba(x)
            return l
        l = self.u_petlji(telo)
        l += self.pre(n.uslov.od)
        x = self.uslov_ili_greska(n.uslov)
        u = n.uslov
        while u.v == 'zagrade':
            u = u.a
        if u.v == 'unarni' and u.op == 'не':
            uslov = x[1:] if x.startswith('!') else '!(%s)' % x
        elif x in ('true', 'false'):
            uslov = 'false' if x == 'true' else 'true'
        else:
            uslov = '!(%s)' % x
        return [('do {', n.od)] + uvuci(l) + [('} while (%s);' % uslov, n.uslov.od)]

    def brojac(self, n):
        s, o = self.nadji(n.prom.ime)
        if s is None:
            self.nepoznato(n.prom)
        if s.vrsta not in ('prom', 'param', 'polje'):
            self.greska(n.prom, 'Бројач петље мора да буде променљива.')
        if s.vrsta == 'param' and s.nepromenljiv:
            self.greska(n.prom, '„%s“ је конст параметар и не може да буде бројач.' % s.pisano)
        return s, o

    def n_za(self, n):
        s, o = self.brojac(n)
        t = pravi(s.tip)
        if t.v not in RED or t.v == 'logicki':
            self.greska(n.prom, 'Бројач петље мора да буде цео број, знак или набрајање, а ово је %s.' % opis(s.tip))
        a, b = self.kao_znak(self.vrednost(n.pocetak)), self.kao_znak(self.vrednost(n.granica))
        # Опсег се проверава само за почетак: петља „до -1“ која се не изврши ниједном је исправна.
        ka = self.prilagodi(a, s.tip, n.pocetak)
        kb = self.prilagodi(b, pravi(s.tip) if t.v != 'ceo' else CEO64, n.granica)
        korak = self.vrednost(n.korak) if n.korak else None
        if korak is not None:
            if pravi(korak.tip).v not in ('ceo', 'cpp'):
                self.greska(n.korak, 'Корак мора да буде цео број.')
            if korak.konst is not None and korak.konst < 1:
                self.greska(n.korak, 'Корак мора да буде већи од нуле. За бројање уназад служи „надоле“.')
        minus = moze_biti_minus(a) or moze_biti_minus(b)
        pravo = t.v == 'ceo' and not s.tip.ispar and s.vrsta != 'polje' and (
            (t is CEO or (t.podloga == 'int32_t' and s.tip.min == CEO.min)) and pravi(b.tip).bita <= 32 or
            (t.podloga == 'uint32_t' and not n.nadole and not minus))
        ime = s.cpp if s.ns is None or s.ns == self.ns else self.kval(s)
        if s.vrsta == 'polje':
            ime = (o.pristup if o.vrsta == 'sa' else '') + s.cpp
        s.koriscen = True
        tip = t.podloga if pravo else 'int32_t' if t.v != 'ceo' or t.bita < 32 else 'int64_t'
        k = ime if pravo else self.novo_ime(s.cpp)
        deklarisi = '' if pravo and s.van_petlje else tip + ' '
        if pravo and s.van_petlje and b.konst is None and not b.stalno:
            # Граница се рачуна једном, пре петље.
            g = self.novo_ime(s.cpp + '_do')
            granica, pocetak, ispred = g, '%s = %s' % (k, ka), 'const %s %s = %s;' % (tip, g, kb)
        elif b.stalno:
            granica, pocetak, ispred = u_zagradi(Izr(kb, b.tip, b.prio), P_SAB), '%s%s = %s' % (deklarisi, k, ka), None
        else:
            g = s.cpp + '_do'
            if g in self.zauzeta:
                g = self.novo_ime(g)
            granica, pocetak, ispred = g, '%s%s = %s, %s = %s' % (deklarisi, k, ka, g, kb), None
        if korak is None or korak.konst == 1:
            pomak = k + ('--' if n.nadole else '++')
        else:
            pomak = '%s %s= %s' % (k, '-' if n.nadole else '+', korak.kod)
        glava = 'for (%s; %s %s %s; %s)' % (pocetak, k, '>=' if n.nadole else '<=', granica, pomak)
        self.mesto = n.od
        prvi = []
        if not pravo:
            kod = k if t.v == 'ceo' else 'static_cast<%s>(%s)' % (self.cpp_tip(pravi(s.tip)), k)
            if t.v == 'ceo' and pravi(s.tip).podloga != tip:
                kod = 'static_cast<%s>(%s)' % (pravi(s.tip).podloga, k)
            prvi = [('%s%s = %s;' % ('' if s.van_petlje else '[[maybe_unused]] %s ' % self.cpp_tip(pravi(s.tip)), ime, kod), n.od)]
        l = self.telo_petlje(glava, n.telo, prvi)
        if ispred:
            return [('{', n.od), ('    ' + ispred, n.od)] + uvuci(l) + [('}', n.od)]
        return l

    def telo_petlje(self, glava, telo, prvi):
        l, kratko = self.u_petlji(lambda: self.telo(telo))
        return self.spoji(glava, prvi + l, kratko and not prvi, self.mesto)

    def n_zaSvaki(self, n):
        s, o = self.brojac(n)
        x = self.vrednost(n.niz)
        t = pravi(x.tip)
        self.mesto = n.od
        kod = u_float(x.kod)
        if t.v in ('niz', 'otvoren', 'cpp'):
            el = t.nad if t.v != 'cpp' else s.tip
        elif t.v in ('niska', 'tekst'):
            el = ZNAK
            if t.v == 'tekst':
                kod = 'srb::niska(%s)' % kod
        elif t.v == 'skup':
            return self.za_svaki_iz_skupa(n, s, o, x, t)
        else:
            self.greska(n.niz, 'После „из“ иде низ, ниска или скуп, а ово је %s.' % opis(x.tip))
        if pravi(s.tip).v == 'klasa':
            self.greska(n.prom, 'Објекат не може да се преписује у петљи. Користи бројач и индекс.')
        isti_tip = isti(el, s.tip)
        ime = (o.pristup if o.vrsta == 'sa' else '') + s.cpp if s.vrsta == 'polje' else self.kval(s)
        s.koriscen = True
        if not s.van_petlje and isti_tip and t.v != 'cpp':
            veliki = pravi(s.tip).v in ('niska', 'slog', 'niz')
            return self.telo_petlje('for (%s %s : %s)' % (self.cpp_tip(pravi(s.tip)) if not veliki else self.cpp_tip(s.tip), ime, kod), n.telo, [])
        e = self.novo_ime(s.cpp)
        izr = Izr(e, el if t.v != 'cpp' else pravi(s.tip), prost=True)
        vr = self.prilagodi(izr, s.tip, n.niz)
        prvi = [('%s%s = %s;' % ('' if s.van_petlje else self.cpp_tip(pravi(s.tip)) + ' ', ime, vr), n.od)]
        return self.telo_petlje('for (const auto& %s : %s)' % (e, kod) if pravi(el).v in ('niska', 'slog', 'niz') else
                                'for (auto %s : %s)' % (e, kod), n.telo, prvi)

    def za_svaki_iz_skupa(self, n, s, o, x, t):
        if x.elementi is not None:
            t = self.tip_skupa(x, n.niz)
            x = Izr(self.skup_kod(x, t, n.niz), t, P_IME)
        e = self.novo_ime(s.cpp)
        izr = Izr('static_cast<%s>(%s)' % (self.cpp_tip(pravi(t.nad)), e), t.nad)
        ime = (o.pristup if o.vrsta == 'sa' else '') + s.cpp if s.vrsta == 'polje' else self.kval(s)
        s.koriscen = True
        glava = 'for (int32_t %s = %s; %s <= %s; %s++)' % (e, self.gran(t, 'min'), e, self.gran(t, 'max'), e)
        kod = self.prilagodi(izr, s.tip, n.niz)
        prvi = [('if (!%s.sadrzi(%s)) continue;' % (u_zagradi(x, P_IME), e), n.od),
                ('%s%s = %s;' % ('' if s.van_petlje else self.cpp_tip(pravi(s.tip)) + ' ', ime, kod), n.od)]
        return self.telo_petlje(glava, n.telo, prvi)

    def tip_skupa(self, x, e):
        """Тип скупа написаног у загради, према елементима."""
        el = [self.kao_znak(y) for a, b, c in x.elementi for y in (a, b) if y is not None]
        if not el:
            self.greska(e, 'Скуп је празан.')
        if pravi(el[0].tip).v == 'nabrajanje':
            b = pravi(el[0].tip)
            return Tip('skup', None, nad=b, min=b.min, max=b.max, min_kod=b.min_kod, max_kod=b.max_kod, kod_ns=b.kod_ns)
        if [y for y in el if y.konst is None or pravi(y.tip).v != pravi(el[0].tip).v]:
            self.greska(e, 'Скуп у загради овде мора да буде од константи. Стави га прво у променљиву типа „скуп од …“.')
        el.sort(key=lambda y: y.konst)
        if el[-1].konst - el[0].konst >= 256:
            self.greska(e, 'Скуп има највише 256 вредности.')
        return Tip('skup', None, nad=pravi(el[0].tip), min=el[0].konst, max=el[-1].konst, min_kod=el[0].kod, max_kod=el[-1].kod, kod_ns=self.ns)

    def n_slucaj(self, n):
        x = self.kao_znak(self.vrednost(n.sta))
        t = pravi(x.tip)
        if t.v not in RED + ('cpp', 'niska'):
            self.greska(n.sta, '„Случај“ бира по целом броју, знаку или набрајању, а ово је %s.' % opis(x.tip))
        opseg = [1 for v, telo in n.grane for a in v if a.v == 'opseg']
        lanac = bool(opseg) or t.v == 'niska' or (self.petlje and [1 for v, telo in n.grane if ima_prekini(telo)]) or \
            (self.petlje and n.inace and ima_prekini(n.inace))
        vidjeno = {}
        self.mesto = n.od
        grane = []
        y = x
        ispred = None
        if lanac and not x.prost:
            y = Izr(self.novo_ime('slucxaj'), x.tip, prost=True)
            ispred = 'const auto %s = %s;' % (y.kod, u_float(x.kod))
        for vrednosti, telo in n.grane:
            uslovi = []
            for a in vrednosti:
                if a.v == 'opseg':
                    p, q = self.kao_znak(self.vrednost(a.a)), self.kao_znak(self.vrednost(a.b))
                    self.grana_ok(p, x, a.a)
                    self.grana_ok(q, x, a.b)
                    d, g = p.konst, q.konst
                    if d is not None and g is not None and d > g:
                        self.greska(a, 'Опсег је празан: почетак је већи од краја.')
                    u1, u2 = self.poredi('>=', y, p, a), self.poredi('<=', y, q, a)
                    uslovi.append('%s && %s' % (u_zagradi(u1, 8), u_zagradi(u2, 8)))
                else:
                    p = self.kao_znak(self.vrednost(a)) if t.v != 'niska' else self.vrednost(a)
                    self.grana_ok(p, x, a)
                    d = g = p.konst if t.v != 'niska' else None
                    uslovi.append(self.poredi('=', y, p, a).kod if lanac else self.prilagodi(p, x.tip, a))
                if d is not None and g is not None and g - d < 300:
                    for k in range(d, g + 1):
                        if k in vidjeno:
                            self.greska(a, 'Ова вредност већ постоји у другој грани.')
                        vidjeno[k] = 1
            self.mesto = telo.od
            if lanac:
                l, kratko = self.telo(telo)
            else:
                staro = self.petlje
                self.petlje = staro + ['switch'] if staro else staro
                l, kratko = self.telo(telo)
                self.petlje = staro
            grane.append((uslovi, l, kratko, vrednosti[0].od))
        inace = None
        if n.inace is not None:
            inace = []
            for z in n.inace:
                self.mesto = z.od
                inace += self.naredba(z)
        if lanac:
            l = self.slucaj_lanac(n, grane, inace)
        else:
            l = [('switch (%s) {' % u_float(x.kod), n.od)]
            for uslovi, telo, kratko, od in grane:
                glava = ' '.join(['case %s:' % u for u in uslovi])
                kraj = not telo or not telo[-1][0].startswith(('return', 'continue;', 'goto '))
                if kratko and len(glava) + len(telo[0][0]) < SIRINA and '//' not in telo[0][0]:
                    l.append(('    %s %s%s' % (glava, telo[0][0], ' break;' if kraj else ''), telo[0][1]))
                else:
                    l.append(('    %s {' % glava, od))
                    l += uvuci(uvuci(telo))
                    l.append(('        break;', od)) if kraj else None
                    l.append(('    }', od))
            l.append(('    default:', n.od))
            if inace:
                l += uvuci(uvuci(inace))
            if not inace or not inace[-1][0].startswith(('return', 'continue;', 'goto ')):
                l.append(('        break;', n.od))
            l.append(('}', n.do))
        if ispred:
            l = [('{', n.od), ('    ' + ispred, n.od)] + uvuci(l) + [('}', n.od)]
        return l

    def grana_ok(self, p, x, a):
        if not p.stalno:
            self.greska(a, 'Вредност у грани мора да буде константа.')
        self.prilagodi(p, x.tip, a)

    def slucaj_lanac(self, n, grane, inace):
        l = []
        for i in range(len(grane)):
            uslovi, telo, kratko, od = grane[i]
            if len(uslovi) > 1:
                uslovi = ['(%s)' % u if '&&' in u else u for u in uslovi]
            l.append((('} else ' if i else '') + 'if (%s) {' % ' || '.join(uslovi), od))
            l += uvuci(telo)
        if not grane:
            return [('{', n.od)] + uvuci(inace or []) + [('}', n.od)]
        if inace:
            l.append(('} else {', n.od))
            l += uvuci(inace)
        l.append(('}', n.do))
        return l

    def n_sa(self, n):
        stari = self.opseg
        prvi = []
        try:
            for e in n.objekti:
                while e.v == 'zagrade':
                    e = e.a
                x = self.vrednost(e)
                t = pravi(x.tip)
                if t.v == 'pok':
                    self.greska(e, '„Са“ иде уз слог или објекат. Додај ^ иза показивача.')
                if t.v == 'cpp':
                    self.greska(e, '„Са“ не зна која поља има C++ тип. Пиши пуно име, на пример %s.CR1' % self.isecak(e))
                if t.v not in ('slog', 'klasa'):
                    self.greska(e, '„Са“ иде уз слог или објекат, а ово је %s.' % opis(x.tip))
                ime = self.novo_ime('sa')
                prvi.append(('%s %s = %s;' % ('auto&' if x.lv or x.zasto else 'auto&&', ime, x.kod), e.od))
                o = Opseg('sa', self.opseg)
                o.pristup = ime + '.'
                if t.v == 'klasa':
                    o.klasa = t
                    o.objekat = t
                else:
                    for p in t.polja:
                        o.imena[p.ime] = p
                o.lv, o.zasto = x.lv, x.zasto
                self.opseg = o
            self.mesto = n.od
            l, _ = self.telo(n.telo)
        finally:
            self.opseg = stari
        return [('{', n.od)] + uvuci(prvi + l) + [('}', n.do)]

    def n_oznaka(self, n):
        s = self.nadji_oznaku(n.oznaka)
        if s.potpuna:
            self.greska(n.oznaka, 'Ознака „%s“ већ стоји на другом месту.' % s.pisano)
        s.potpuna = True
        l = self.naredba(n.naredba)
        return [(s.cpp + ':', n.od)] + (l or [(';', n.od)])

    def nadji_oznaku(self, n):
        s = self.oznake.get(n.ime)
        if s is None:
            self.greska(n, 'Ознака „%s“ није најављена у одељку „ознака“.' % n.pisano)
        s.koriscen = True
        return s

    def n_skoci(self, n):
        s = self.nadji_oznaku(n.oznaka)
        s.skokovi.append(n.oznaka)
        return [('goto %s;' % s.cpp, n.od)]

    def n_prekini(self, n):
        if not self.petlje:
            self.greska(n, '„Прекини“ има смисла само у петљи.')
        return [('break;', n.od)]

    def n_nastavi(self, n):
        if not self.petlje:
            self.greska(n, '„Настави“ има смисла само у петљи.')
        return [('continue;', n.od)]

    def n_izadji(self, n):
        if n.vrednost is not None:
            if self.vraca is None:
                self.greska(n, 'Само функција враћа вредност, а ово је процедура.')
            return [('return %s;' % self.za_tip(n.vrednost, self.vraca), n.od)]
        return [('return rezultat;' if self.vraca is not None else 'return;', n.od)]

    # ---- уметнути C++ и асемблер ----

    def n_sirovo(self, n):
        if n.jezik == 'асм':
            return self.asembler(n)
        # Сваки ред памти своје место, да би грешка C++ преводиоца довела на прави ред.
        l, mesto = [], n.mesto
        for stari, novi in zip(n.sadrzaj.split('\n'), self.zameni_imena(n.sadrzaj).split('\n')):
            l.append((novi.rstrip(), mesto))
            mesto += len(stari) + 1
        while l and not l[0][0]:
            l.pop(0)
        while l and not l[-1][0]:
            l.pop()
        uvlaka = min([len(r) - len(r.lstrip()) for r, _ in l if r] or [0])
        return [(r[uvlaka:], m) for r, m in l]

    def zameni_imena(self, tekst):
        izlaz, kraj = [], 0
        for p, k in reci_iz(tekst):
            izlaz.append(tekst[kraj:p])
            izlaz.append(self.ime_u_cpp(malo(tekst[p:k])))
            kraj = k
        izlaz.append(tekst[kraj:])
        return ''.join(izlaz)

    def ime_u_cpp(self, ime):
        s, o = self.nadji(ime)
        if s is None:
            return u_cpp_ime(ime)
        s.koriscen = True
        if s.vrsta == 'modul':
            return s.modul.ns
        if s.vrsta == 'tip':
            return self.cpp_tip(s.tip)
        if s.vrsta in ('polje', 'metoda', 'svojstvo'):
            return (o.pristup if o.vrsta == 'sa' else '') + s.cpp
        return self.kval(s)

    def asembler(self, n):
        redovi = [r.strip() for r in n.sadrzaj.replace('\r', '').split('\n')]
        redovi = [r for r in redovi if r and not r.startswith('//')]
        operandi, kod = [], []
        for r in redovi:
            z, i, izlaz = r, 0, []
            while i < len(z):
                if z[i] == '%' and i + 1 < len(z) and je_slovo(z[i + 1]):
                    k = i + 1
                    while k < len(z) and (je_slovo(z[k]) or je_cifra(z[k])):
                        k += 1
                    ime = z[i + 1:k]
                    e = self.cvor_imena(ime, n)
                    x = self.vrednost(e)
                    if pravi(x.tip).v not in RED + ('realan', 'pok', 'cpp') or (pravi(x.tip).bita > 32):
                        self.greska(n, 'У асемблер могу само прости типови до 32 бита, а „%s“ је %s.' % (ime, opis(x.tip)))
                    if x.kod not in [o[0] for o in operandi]:
                        operandi.append((x.kod, x.lv))
                    izlaz.append('%' + str([o[0] for o in operandi].index(x.kod)))
                    i = k
                else:
                    izlaz.append(z[i])
                    i += 1
            kod.append(''.join(izlaz))
        tekst = '\\n\\t'.join([navodnici(r) for r in kod])
        if not operandi:
            return [('asm volatile("%s" : : : "cc", "memory");' % tekst.replace('%', '%%').replace('{', '%{').replace('}', '%}').replace('|', '%|'), n.od)]
        izlazi = [o for o in operandi if o[1]]
        ulazi = [o for o in operandi if not o[1]]
        if ulazi and izlazi:  # редни бројеви: прво излази, па улази
            red = izlazi + ulazi
            mapa = {}
            for i in range(len(operandi)):
                mapa['%' + str(i)] = '%\x03' + str(red.index(operandi[i]))
            for a in sorted(mapa, key=lambda q: -len(q)):
                tekst = tekst.replace(a, mapa[a])
            tekst = tekst.replace('\x03', '')
        return [('asm volatile("%s" : %s : %s : "cc", "memory");' % (tekst.replace('{', '%{').replace('}', '%}').replace('|', '%|'), ', '.join(['"+r"(%s)' % o[0] for o in izlazi]),
                                                 ', '.join(['"r"(%s)' % o[0] for o in ulazi])), n.od)]


def moze_biti_minus(x):
    if x.konst is not None:
        return x.konst < 0
    return x.tip.min is None or x.tip.min < 0


def ima_prekini(c):
    """Да ли у телу гране има „прекини“ који се односи на спољну петљу."""
    if isinstance(c, (list, tuple)):
        for x in c:
            if (isinstance(x, (list, tuple)) or hasattr(x, '__dict__')) and ima_prekini(x):
                return True
        return False
    v = getattr(c, 'v', None)
    if v == 'prekini' or (v == 'sirovo' and 'break' in c.sadrzaj):
        return True
    if v is None or v in ('za', 'zaSvaki', 'dok', 'ponavljaj', 'ime'):
        return False
    for x in deca(c):
        if ima_prekini(x):
            return True
    return False

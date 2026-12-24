"""Парсер: токени → синтаксно стабло. Иста правила и исте поруке као jezik/parser.js,
који проверава програм док се куца. Тест упоређује стабла која праве."""
from .lekser import Lekser, Greska
from .reci import DIREKTIVE_POTPROGRAMA

POREDJENJA = ('=', '<>', '<', '<=', '>', '>=', 'међу')
SABIRANJE = ('+', '-', 'или', 'ексили')
MNOZENJE = ('*', '/', 'дел', 'ост', 'и', 'помл', 'помд', '<<', '>>')
DODELE = (':=', '+=', '-=', '*=', '/=')
POTPROGRAMI = ('процедура', 'функција', 'конструктор', 'деструктор', 'оператор')
ODELJCI = ('конст', 'тип', 'променљива', 'ознака') + POTPROGRAMI
VIDLJIVOST = ('јавно', 'заштићено', 'приватно')
OPERATORI = ('+', '-', '*', '/', '=', '<>', '<', '<=', '>', '>=', 'дел', 'ост', 'и', 'или', 'не', 'ексили', 'помл', 'помд')
POCECI_NAREDBI = ('почетак', 'ако', 'случај', 'за', 'док', 'понављај', 'са', 'скочи', 'прекини', 'настави', 'изађи', 'цпп', 'асм')


class Cvor:
    """Чвор стабла: v је врста, od и do место у тексту, остало зависи од врсте."""
    def __init__(self, v, od, do, **polja):
        self.v = v
        self.od = od
        self.do = do
        for k in polja:
            setattr(self, k, polja[k])


class Parser:
    def __init__(self, tekst, definisano=(), ukljuci=None):
        l = Lekser(tekst, definisano, ukljuci).sve()
        self.tekst = tekst
        self.l = l
        self.tokeni = l.tokeni
        self.greske = l.greske
        self.komentari = l.komentari
        self.zaglavlja = l.zaglavlja
        self.p = 0
        self.t = self.tokeni[0]
        self.stablo = None
        try:
            self.stablo = self.datoteka()
        except Greska as g:
            self.zabelezi(g)
        self.greske.sort(key=lambda g: g.od)

    # ---- помоћне радње ----

    def tok(self, k):
        i = self.p + k
        return self.tokeni[i] if i < len(self.tokeni) else self.tokeni[-1]

    def je(self, r, k=0):
        t = self.t if k == 0 else self.tok(k)
        return t.vrednost == r and (t.vrsta == 'rec' or t.vrsta == 'znak')

    def je_neki(self, lista, k=0):
        t = self.t if k == 0 else self.tok(k)
        return (t.vrsta == 'rec' or t.vrsta == 'znak') and t.vrednost in lista

    def je_rec(self, r):
        return self.t.vrsta == 'ime' and self.t.vrednost == r

    def je_ime(self, k=0):
        t = self.t if k == 0 else self.tok(k)
        return t.vrsta == 'ime' or t.vrsta == 'cpp'

    def uzmi(self):
        t = self.t
        if self.p < len(self.tokeni) - 1:
            self.p += 1
            self.t = self.tokeni[self.p]
        return t

    def ako(self, r):
        return self.uzmi() if self.je(r) else None

    def kraj(self):
        return self.tokeni[self.p - 1].do if self.p > 0 else 0

    def opis_tokena(self):
        t = self.t
        if t.vrsta == 'kraj':
            return 'крај датотеке'
        if t.vrsta == 'rec':
            return 'реч „%s“' % t.tekst
        return '„%s“' % (t.tekst[:24] + '…' if len(t.tekst) > 24 else t.tekst)

    def baci(self, poruka, t=None):
        t = t or self.t
        raise Greska(t.od, max(t.do, t.od + 1), poruka)

    def zabelezi(self, g):
        if not self.greske or self.greske[-1].od != g.od:
            self.greske.append(g)

    def mora(self, r, gde=''):
        t = self.ako(r)
        if not t:
            self.baci('Очекује се „%s“%s, а нађено је %s.' % (r, gde and ' ' + gde, self.opis_tokena()))
        return t

    def cvor(self, v, od, **p):
        return Cvor(v, od, self.kraj(), **p)

    def tz(self, gde=''):
        if self.ako(';'):
            return
        self.zabelezi(Greska(max(self.kraj() - 1, 0), self.kraj(), 'Недостаје „;“%s.' % (gde and ' ' + gde)))

    def ime(self, sta='име'):
        t = self.t
        if not self.je_ime():
            if t.vrsta == 'rec':
                self.baci('„%s“ је резервисана реч и не може да буде %s.%s' % (t.tekst, sta,
                    ' За бројач петље узми, на пример, „ј“, „к“ или „н“.' if t.vrednost == 'и' else ''))
            self.baci('Очекује се %s, а нађено је %s.' % (sta, self.opis_tokena()))
        self.uzmi()
        cpp = t.vrsta == 'cpp'
        return Cvor('ime', t.od, t.do, ime=t.tekst if cpp else t.vrednost, pisano=t.tekst, cpp=cpp)

    def lista(self, f, razdvaja=','):
        l = [f()]
        while self.ako(razdvaja):
            l.append(f())
        return l

    def preskoci_do(self, reci):
        while self.t.vrsta != 'kraj' and not self.je_neki(reci):
            self.uzmi()

    # ---- целине ----

    def datoteka(self):
        if self.je('модул'):
            return self.modul()
        od = self.t.od
        self.mora('програм', 'на почетку')
        naziv = self.ime('име програма')
        self.tz('после имена програма')
        koristi = self.deo_koristi()
        dekl = self.deklaracije(True)
        telo = None
        try:
            telo = self.blok()
            self.mora('.', 'после последњег „крај“')
        except Greska as g:
            self.zabelezi(g)
            return self.cvor('program', od, naziv=naziv, koristi=koristi, dekl=dekl, telo=telo)
        if self.t.vrsta != 'kraj':
            self.zabelezi(Greska(self.t.od, self.t.do, 'После „крај.“ не сме да буде кода.'))
        return self.cvor('program', od, naziv=naziv, koristi=koristi, dekl=dekl, telo=telo)

    def modul(self):
        od = self.t.od
        self.uzmi()
        naziv = self.ime('име модула')
        self.tz('после имена модула')
        spoljni = None
        if self.je_rec('спољни'):
            self.uzmi()
            spoljni = self.niska('име C++ заглавља')
            self.tz()
        self.mora('интерфејс')
        koristi = self.deo_koristi()
        dekl = self.deklaracije(False)
        impl = None
        if not spoljni:
            self.mora('имплементација')
            impl = Cvor('impl', self.kraj(), 0, koristi=self.deo_koristi(), dekl=self.deklaracije(True), telo=None)
            if self.je('почетак'):
                impl.telo = self.blok()
            else:
                self.mora('крај', 'на крају модула')
        else:
            self.mora('крај', 'на крају модула')
        try:
            self.mora('.', 'после последњег „крај“')
        except Greska as g:
            self.zabelezi(g)
        return self.cvor('modul', od, naziv=naziv, spoljni=spoljni, koristi=koristi, dekl=dekl, impl=impl)

    def deo_koristi(self):
        if not self.ako('користи'):
            return []
        l = self.lista(lambda: self.ime('име модула'))
        self.tz('после списка модула')
        return l

    def niska(self, sta):
        if self.t.vrsta != 'niska':
            self.baci("Очекује се %s између знакова ', а нађено је %s." % (sta, self.opis_tokena()))
        return self.uzmi().vrednost

    # ---- декларације ----

    def deklaracije(self, sa_telima):
        izlaz = []
        while True:
            try:
                if self.ako('конст'):
                    self.odeljak(izlaz, self.konstanta)
                elif self.ako('тип'):
                    self.odeljak(izlaz, self.tip_dekl)
                elif self.ako('променљива'):
                    self.odeljak(izlaz, lambda: self.prom_dekl('prom'))
                elif self.ako('ознака'):
                    od = self.kraj()
                    imena = self.lista(lambda: self.ime('име ознаке'))
                    izlaz.append(self.cvor('oznake', od, imena=imena))
                    self.tz()
                elif self.je_neki(POTPROGRAMI):
                    izlaz.append(self.potprogram(sa_telima))
                elif self.je_neki(('почетак', 'крај', 'имплементација')) or self.t.vrsta == 'kraj':
                    return izlaz
                else:
                    self.baci('Очекује се декларација (конст, тип, променљива, процедура, функција) или „почетак“, а нађено је %s.' % self.opis_tokena())
            except Greska as g:
                self.zabelezi(g)
                pre = self.p
                self.preskoci_do(ODELJCI + ('почетак', 'крај', 'имплементација'))
                if self.p == pre and self.je('крај'):
                    return izlaz
                if self.p == pre and not self.je('почетак'):
                    self.uzmi()

    def odeljak(self, izlaz, f):
        if not self.je_ime():
            self.ime()
        while self.je_ime():
            pre = self.p
            try:
                izlaz.append(f())
            except Greska as g:
                self.zabelezi(g)
                self.preskoci_do((';',) + ODELJCI + ('почетак', 'крај', 'имплементација'))
                self.ako(';')
                if self.p == pre:
                    self.uzmi()

    def konstanta(self):
        od = self.t.od
        naziv = self.ime('име константе')
        t = self.tip() if self.ako(':') else None
        if self.je(':='):
            self.baci('Константа се задаје знаком „=“, не „:=“.')
        self.mora('=', 'после имена константе')
        vrednost = self.pocetna()
        self.tz('после константе')
        return self.cvor('konst', od, naziv=naziv, tip=t, vrednost=vrednost)

    def tip_dekl(self):
        od = self.t.od
        naziv = self.ime('име типа')
        self.mora('=', 'после имена типа')
        t = self.tip()
        self.tz('после типа')
        return self.cvor('tip', od, naziv=naziv, tip=t)

    def prom_dekl(self, v):
        od, uputstva = self.t.od, self.t.uputstva
        imena = self.lista(lambda: self.ime('име променљиве'))
        self.mora(':', 'после имена променљиве')
        t = self.tip()
        adresa = vrednost = None
        if self.je_rec('апсолутно'):
            self.uzmi()
            adresa = self.izraz()
        if self.je(':='):
            self.baci('Почетна вредност се у декларацији задаје знаком „=“, не „:=“.')
        if self.ako('='):
            vrednost = self.pocetna()
        if not (v == 'polje' and self.je('крај')):
            self.tz('после декларације')
        return self.cvor(v, od, imena=imena, tip=t, adresa=adresa, vrednost=vrednost, uputstva=uputstva)

    def pocetna(self):
        """Почетна вредност: израз, (1, 2, 3) за низ или (х: 1; у: 2) за слог."""
        if not self.je('('):
            return self.izraz()
        pre, od = self.p, self.t.od
        self.uzmi()
        if self.je_ime() and self.je(':', 1):
            def polje():
                n = self.ime()
                self.mora(':')
                return (n, self.pocetna())
            polja = self.lista(polje, ';')
            self.mora(')')
            return self.cvor('slogVrednost', od, polja=polja)
        l = self.lista(self.pocetna)
        if len(l) > 1 or (l[0].v == 'nizVrednost' and self.je(')') and not self.je_neki(MNOZENJE + SABIRANJE, 1)):
            self.mora(')')
            return self.cvor('nizVrednost', od, elementi=l)
        self.p = pre
        self.t = self.tokeni[pre]
        return self.izraz()

    # ---- типови ----

    def tip(self):
        od = self.t.od
        if self.ako('испарљив'):
            t = self.tip()
            return self.cvor('tIsparljiv', od, tip=t)
        if self.ako('^'):
            na = self.naziv_tipa()
            return self.cvor('tPokazivac', od, na=na)
        if self.ako('паковано'):
            if not self.je_neki(('слог', 'низ')):
                self.baci('После „паковано“ иде „слог“ или „низ“.')
            t = self.tip()
            t.pakovano = True
            return t
        if self.ako('низ'):
            opsezi = None
            if self.ako('['):
                opsezi = self.lista(self.opseg)
                self.mora(']')
            self.mora('од', 'после „низ“')
            el = self.tip()
            return self.cvor('tNiz', od, opsezi=opsezi, tip=el)
        if self.ako('скуп'):
            self.mora('од', 'после „скуп“')
            el = self.tip()
            return self.cvor('tSkup', od, tip=el)
        if self.ako('слог'):
            polja = []
            while self.je_ime():
                try:
                    polja.append(self.prom_dekl('polje'))
                except Greska as g:
                    self.zabelezi(g)
                    self.preskoci_do((';', 'крај', 'почетак'))
                    self.ako(';')
            self.mora('крај', 'на крају слога')
            return self.cvor('tSlog', od, polja=polja, pakovano=False)
        if self.je('класа'):
            return self.klasa()
        if self.je_neki(('процедура', 'функција')):
            fja = self.uzmi().vrednost == 'функција'
            param = self.parametri()
            vraca = None
            if fja:
                self.mora(':', 'и тип резултата функције')
                vraca = self.naziv_tipa()
            return self.cvor('tPotprogram', od, param=param, vraca=vraca)
        if self.ako('('):
            def vrednost():
                n = self.ime('име вредности')
                n.vrednost = self.izraz() if self.ako('=') else None
                return n
            el = self.lista(vrednost)
            self.mora(')', 'на крају набрајања')
            return self.cvor('tNabrajanje', od, vrednosti=el)
        if self.je_ime() and not self.je('..', 1) and not self.je_neki(SABIRANJE + MNOZENJE, 1):
            return self.naziv_tipa()
        if self.t.vrsta == 'rec' and self.t.vrednost != 'не':
            self.baci('Очекује се тип, а нађено је %s.' % self.opis_tokena())
        return self.opseg()

    def naziv_tipa(self):
        od = self.t.od
        naziv = self.ime('име типа')
        duzina = None
        if naziv.ime == 'ниска' and self.ako('['):
            duzina = self.izraz()
            self.mora(']')
        return self.cvor('tIme', od, naziv=naziv, duzina=duzina)

    def opseg(self):
        od = self.t.od
        a = self.prost_izraz()
        if not self.je('..'):
            if a.v == 'ime':
                return self.cvor('tIme', od, naziv=a, duzina=None)
            self.baci('Опсег се пише са две тачке, на пример 1..10.')
        self.uzmi()
        b = self.prost_izraz()
        return self.cvor('tOpseg', od, a=a, b=b)

    def klasa(self):
        od = self.t.od
        self.uzmi()
        if self.je(';'):
            return self.cvor('tKlasa', od, osnova=None, clanovi=[], unapred=True)
        osnova = None
        if self.ako('('):
            osnova = self.ime('име основне класе')
            self.mora(')')
        clanovi = []
        vidljivost = 'јавно'
        while not self.je('крај'):
            if self.t.vrsta == 'kraj':
                self.baci('Класа није затворена: недостаје „крај“.')
            pre = self.p
            try:
                if self.je_neki(VIDLJIVOST):
                    vidljivost = self.uzmi().vrednost
                    continue
                if self.je('својство'):
                    clan = self.svojstvo()
                elif self.je_neki(POTPROGRAMI):
                    clan = self.potprogram(False, True)
                elif self.je_ime():
                    clan = self.prom_dekl('polje')
                else:
                    self.baci('Очекује се поље, метода или својство класе, а нађено је %s.' % self.opis_tokena())
                clan.vidljivost = vidljivost
                clanovi.append(clan)
            except Greska as g:
                self.zabelezi(g)
                self.preskoci_do((';', 'крај', 'почетак') + VIDLJIVOST + POTPROGRAMI)
                if self.je('почетак'):
                    raise g
                self.ako(';')
                if self.p == pre:
                    self.uzmi()
        self.mora('крај')
        return self.cvor('tKlasa', od, osnova=osnova, clanovi=clanovi, unapred=False)

    def svojstvo(self):
        od = self.t.od
        self.uzmi()
        naziv = self.ime('име својства')
        self.mora(':')
        t = self.naziv_tipa()
        cita = pise = None
        if self.je_rec('чита'):
            self.uzmi()
            cita = self.ime()
        if self.je_rec('пише'):
            self.uzmi()
            pise = self.ime()
        if not cita and not pise:
            self.baci('Својство мора да има „чита“ или „пише“.')
        self.tz('после својства')
        return self.cvor('svojstvo', od, naziv=naziv, tip=t, cita=cita, pise=pise)

    # ---- потпрограми ----

    def parametri(self):
        if not self.ako('('):
            return []
        if self.ako(')'):
            return []

        def jedan():
            od = self.t.od
            prenos = 'променљива' if self.ako('променљива') else 'конст' if self.ako('конст') else None
            imena = self.lista(lambda: self.ime('име параметра'))
            self.mora(':', 'и тип параметра')
            t = self.tip() if self.je('низ') else self.naziv_tipa()
            vrednost = self.izraz() if self.ako('=') else None
            return self.cvor('param', od, prenos=prenos, imena=imena, tip=t, vrednost=vrednost)
        l = self.lista(jedan, ';')
        self.mora(')', 'на крају списка параметара')
        return l

    def potprogram(self, sa_telom, u_klasi=False):
        od = self.t.od
        vrsta = self.uzmi().vrednost
        vlasnik = None
        if vrsta == 'оператор':
            if not self.je_neki(OPERATORI):
                self.baci('После „оператор“ иде знак, на пример +.')
            t = self.uzmi()
            naziv = Cvor('ime', t.od, t.do, ime=t.vrednost, pisano=t.tekst, cpp=False)
        else:
            naziv = self.ime('име потпрограма')
            if not u_klasi and self.ako('.'):
                vlasnik = naziv
                naziv = self.ime('име методе')
        param = self.parametri()
        vraca = None
        if vrsta == 'функција' or vrsta == 'оператор':
            if not self.je(':'):
                self.baci('Функција мора да има тип резултата, на пример „: цео“.')
            self.uzmi()
            vraca = self.naziv_tipa()
        elif self.je(':'):
            self.baci('Само функција враћа вредност, а ово је %s.' % vrsta)
        self.tz('после заглавља')
        dir_ = []
        while self.t.vrsta == 'ime' and self.t.vrednost in DIREKTIVE_POTPROGRAMA:
            d = self.uzmi().vrednost
            cpp_ime = None
            if d == 'спољна' or d == 'прекид':
                cpp_ime = self.niska("име обраде прекида (нпр. 'TIM2_IRQHandler')" if d == 'прекид' else 'C++ име')
            self.tz('после „%s“' % d)
            dir_.append((d, cpp_ime))
        p = dict(vrsta=vrsta, naziv=naziv, vlasnik=vlasnik, param=param, vraca=vraca, dir=dir_, dekl=None, telo=None)
        if sa_telom and not [d for d in dir_ if d[0] in ('унапред', 'спољна')]:
            p['dekl'] = self.deklaracije(True)
            p['telo'] = self.blok()
            self.tz('после „крај“ потпрограма')
        return self.cvor('potprogram', od, **p)

    # ---- наредбе ----

    def blok(self):
        od = self.t.od
        self.mora('почетак')
        n = self.naredbe(('крај',))
        if not self.ako('крај'):
            self.baci('Блок није затворен: недостаје „крај“.')
        return self.cvor('blok', od, naredbe=n)

    def naredbe(self, do_):
        l = []
        while True:
            while self.ako(';'):
                pass
            if self.je_neki(do_) or self.je('.') or self.t.vrsta == 'kraj':
                return l
            if self.je_neki(POTPROGRAMI + ('променљива', 'конст', 'тип', 'имплементација')):
                return l
            pre = self.p
            try:
                l.append(self.naredba())
                if self.je('иначе') and 'иначе' not in do_:
                    self.baci('Испред „иначе“ не сме да стоји „;“.' if self.tokeni[self.p - 1].vrednost == ';' else '„Иначе“ је овде без свог „ако“.')
                if not self.je_neki(do_) and not self.je(';'):
                    self.tz('на крају наредбе')
            except Greska as g:
                self.zabelezi(g)
                while self.t.vrsta != 'kraj' and not self.je_neki((';', 'крај') + do_ + POCECI_NAREDBI + POTPROGRAMI):
                    self.uzmi()
                if self.p == pre and not self.je_neki(do_):
                    self.uzmi()

    def podnaredba(self):
        if self.je_neki((';', 'крај', 'иначе', 'до')):
            return self.cvor('prazna', self.t.od)
        return self.naredba()

    def naredba(self):
        od = self.t.od
        if self.t.vrsta == 'rec':
            f = getattr(self, 'n_' + _NAREDBE.get(self.t.vrednost, 'x'), None)
            if f:
                self.uzmi() if self.t.vrednost != 'почетак' else None
                return f(od)
        if self.je('иначе'):
            self.baci('„Иначе“ је овде без свог „ако“. Можда је испред њега вишак „;“.')
        if self.je_ime() and self.je(':', 1):
            oznaka = self.ime()
            self.uzmi()
            n = self.podnaredba()
            return self.cvor('oznaka', od, oznaka=oznaka, naredba=n)
        if not self.je_ime() and not self.je_neki(('наслеђено', 'себе', '(')):
            self.baci('Очекује се наредба, а нађено је %s.' % self.opis_tokena())
        levo = self.cinilac()
        if self.je_neki(DODELE):
            op = self.uzmi().vrednost
            desno = self.izraz()
            return self.cvor('dodela', od, levo=levo, op=op, desno=desno)
        if self.je('='):
            self.baci('Додела вредности се пише „:=“. Знак „=“ само пореди.')
        if levo.v not in ('poziv', 'ime', 'clan', 'nasledjeno'):
            self.baci('Ово је израз, а овде мора да стоји наредба.', self.tokeni[self.p - 1])
        return self.cvor('pozivNaredba', od, izraz=levo)

    def n_blok(self, od):
        return self.blok()

    def n_ako(self, od):
        uslov = self.izraz()
        self.mora('онда', 'после услова')
        onda = self.podnaredba()
        if self.je(';') and self.je('иначе', 1):
            t = self.uzmi()
            self.zabelezi(Greska(t.od, t.do, 'Испред „иначе“ не сме да стоји „;“.'))
        inace = self.podnaredba() if self.ako('иначе') else None
        return self.cvor('ako', od, uslov=uslov, onda=onda, inace=inace)

    def n_dok(self, od):
        uslov = self.izraz()
        self.mora('ради', 'после услова')
        telo = self.podnaredba()
        return self.cvor('dok', od, uslov=uslov, telo=telo)

    def n_ponavljaj(self, od):
        l = self.naredbe(('до',))
        self.mora('до', 'и услов на крају петље „понављај“')
        uslov = self.izraz()
        return self.cvor('ponavljaj', od, naredbe=l, uslov=uslov)

    def n_za(self, od):
        if self.je_rec('сваки') and self.je_ime(1):
            self.uzmi()
            prom = self.ime('име променљиве')
            self.mora('из')
            niz = self.izraz()
            self.mora('ради')
            telo = self.podnaredba()
            return self.cvor('zaSvaki', od, prom=prom, niz=niz, telo=telo)
        prom = self.ime('бројач петље')
        self.mora(':=', 'после бројача')
        pocetak = self.izraz()
        if not self.je_neki(('до', 'надоле')):
            self.baci('Очекује се „до“ или „надоле“, а нађено је %s.' % self.opis_tokena())
        nadole = self.uzmi().vrednost == 'надоле'
        granica = self.izraz()
        korak = None
        if self.je_rec('корак'):
            self.uzmi()
            korak = self.izraz()
        self.mora('ради', 'после граница петље')
        telo = self.podnaredba()
        return self.cvor('za', od, prom=prom, pocetak=pocetak, granica=granica, nadole=nadole, korak=korak, telo=telo)

    def n_slucaj(self, od):
        sta = self.izraz()
        self.mora('од', 'после израза')
        grane = []
        inace = None

        def vrednost():
            a = self.prost_izraz()
            if self.ako('..'):
                b = self.prost_izraz()
                return self.cvor('opseg', a.od, a=a, b=b)
            return a
        while not self.je_neki(('крај', 'иначе')) and self.t.vrsta != 'kraj':
            vrednosti = self.lista(vrednost)
            self.mora(':', 'после вредности')
            telo = self.podnaredba()
            grane.append((vrednosti, telo))
            if not self.je_neki(('крај', 'иначе')):
                self.tz('после гране')
        if self.ako('иначе'):
            self.ako(':')
            inace = self.naredbe(('крај',))
        self.mora('крај', 'на крају наредбе „случај“')
        return self.cvor('slucaj', od, sta=sta, grane=grane, inace=inace)

    def n_sa(self, od):
        l = self.lista(self.izraz)
        self.mora('ради')
        telo = self.podnaredba()
        return self.cvor('sa', od, objekti=l, telo=telo)

    def n_skoci(self, od):
        oznaka = self.ime('име ознаке')
        return self.cvor('skoci', od, oznaka=oznaka)

    def n_prekini(self, od):
        return self.cvor('prekini', od)

    def n_nastavi(self, od):
        return self.cvor('nastavi', od)

    def n_izadji(self, od):
        vrednost = None
        if self.ako('('):
            vrednost = self.izraz()
            self.mora(')')
        return self.cvor('izadji', od, vrednost=vrednost)

    def n_cpp(self, od):
        return self.sirovo(od, 'цпп')

    def n_asm(self, od):
        return self.sirovo(od, 'асм')

    def sirovo(self, od, jezik):
        t = self.uzmi()
        self.mora('крај' + jezik)
        return self.cvor('sirovo', od, jezik=jezik, sadrzaj=t.vrednost, mesto=t.od)

    # ---- изрази (приоритети као у Паскалу) ----

    def izraz(self):
        od = self.t.od
        a = self.prost_izraz()
        if not self.je_neki(POREDJENJA):
            return a
        op = self.uzmi().vrednost
        b = self.prost_izraz()
        if self.je_neki(POREDJENJA):
            self.baci('Свако поређење иде у своје заграде: (а > 1) и (б < 5).')
        return self.cvor('binarni', od, op=op, a=a, b=b)

    def prost_izraz(self):
        od = self.t.od
        if self.je_neki(('-', '+')):
            op = self.uzmi().vrednost
            x = self.clan_izraza()
            a = self.cvor('unarni', od, op=op, a=x)
        else:
            a = self.clan_izraza()
        while self.je_neki(SABIRANJE):
            op = self.uzmi().vrednost
            b = self.clan_izraza()
            a = self.cvor('binarni', od, op=op, a=a, b=b)
        return a

    def clan_izraza(self):
        od = self.t.od
        a = self.cinilac()
        while self.je_neki(MNOZENJE):
            op = self.uzmi().vrednost
            b = self.cinilac()
            a = self.cvor('binarni', od, op=op, a=a, b=b)
        return a

    def el_skupa(self):
        a = self.izraz()
        if self.ako('..'):
            b = self.izraz()
            return self.cvor('opseg', a.od, a=a, b=b)
        return a

    def cinilac(self):
        t = self.t
        od = t.od
        if t.vrsta in ('broj', 'realan', 'niska'):
            self.uzmi()
            return self.cvor(t.vrsta, od, vrednost=t.vrednost, tekst=t.tekst)
        if self.je_neki(('тачно', 'нетачно')):
            self.uzmi()
            return self.cvor('logicki', od, vrednost=t.vrednost == 'тачно')
        if self.ako('ништа'):
            return self.cvor('nista', od)
        if self.je_neki(('не', '-', '+')):
            self.uzmi()
            a = self.cinilac()
            return self.cvor('unarni', od, op=t.vrednost, a=a)
        if self.ako('@'):
            a = self.cinilac()
            return self.cvor('adresa', od, a=a)
        if self.ako('['):
            el = [] if self.je(']') else self.lista(self.el_skupa)
            self.mora(']', 'на крају скупа')
            return self.cvor('skup', od, elementi=el)
        if self.ako('('):
            u = self.izraz()
            self.mora(')', 'за отворену заграду')
            a = self.cvor('zagrade', od, a=u)
        elif self.ako('себе'):
            a = self.cvor('sebe', od)
        elif self.ako('наслеђено'):
            naziv = self.ime() if self.je_ime() else None
            a = self.cvor('nasledjeno', od, naziv=naziv)
        elif self.je_ime():
            a = self.ime()
        elif t.vrsta == 'rec':
            self.baci('Очекује се израз, а „%s“ је резервисана реч.' % t.tekst)
        else:
            self.baci('Очекује се израз, а нађено је %s.' % self.opis_tokena())
        while True:
            if self.ako('.'):
                c = self.ime('име поља или методе')
                a = self.cvor('clan', od, a=a, clan=c)
            elif self.ako('^'):
                a = self.cvor('sadrzaj', od, a=a)
            elif self.ako('['):
                ind = self.lista(self.izraz)
                self.mora(']', 'за отворену заграду')
                a = self.cvor('indeks', od, a=a, indeksi=ind)
            elif self.ako('('):
                arg = [] if self.je(')') else self.lista(self.izraz)
                self.mora(')', 'на крају позива')
                a = self.cvor('poziv', od, a=a, arg=arg)
            else:
                return a


_NAREDBE = {
    'почетак': 'blok', 'ако': 'ako', 'док': 'dok', 'понављај': 'ponavljaj', 'за': 'za', 'случај': 'slucaj', 'са': 'sa',
    'скочи': 'skoci', 'прекини': 'prekini', 'настави': 'nastavi', 'изађи': 'izadji', 'цпп': 'cpp', 'асм': 'asm',
}

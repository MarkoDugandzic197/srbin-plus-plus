"""Лексер: текст програма → токени. Исто што и jezik/lekser.js, а уз то
извршава упутства {$ако}, {$укључи}, {$заглавље}, {$поравнање} и {$одељак}."""
from .reci import REZERVISANE, STARE_RECI, UPUTSTVA
from .slova import malo, pismo, strano_slovo, je_slovo, je_cifra

ZNACI2 = ('..', ':=', '<=', '>=', '<>', '<<', '>>', '+=', '-=', '*=', '/=')
ZNACI1 = '+-*/=<>()[],;:.^@'
_HEKSA = {}
for _a, _b in (('абцдеф', 10), ('abcdef', 10)):
    for _i in range(6):
        _HEKSA[_a[_i]] = _b + _i


class Token:
    def __init__(self, vrsta, tekst, vrednost, od, do):
        self.vrsta = vrsta
        self.tekst = tekst
        self.vrednost = vrednost
        self.od = od
        self.do = do
        self.uputstva = None


class Greska(Exception):
    """Грешка везана за место у програму."""
    def __init__(self, od, do, poruka):
        super().__init__(poruka)
        self.od = od
        self.do = do
        self.poruka = poruka


class Lekser:
    def __init__(self, tekst, definisano=(), ukljuci=None, dubina=0):
        self.t = tekst
        self.z = list(tekst)  # приступ месту у ниски је у MicroPython-у спор
        self.n = len(self.z)
        self.i = 0
        self.tokeni = []
        self.greske = []
        self.komentari = []   # (od, do, tekst, jednoredni)
        self.zaglavlja = []
        self.definisano = set(definisano)
        self.uslovi = []      # за сваки отворен {$ако}: [важи ли, важи ли спољашњи, место]
        self.uputstva = []    # чекају следећу променљиву
        self.ukljuci = ukljuci
        self.dubina = dubina

    def aktivno(self):
        return not self.uslovi or self.uslovi[-1][0]

    def greska(self, od, kraj, poruka):
        if self.aktivno():
            self.greske.append(Greska(od, max(kraj, od + 1), poruka))

    def isecak(self, od, do=None):
        return ''.join(self.z[od:self.n if do is None else do])

    def dodaj(self, vrsta, od, vrednost):
        if not self.aktivno():
            return
        t = Token(vrsta, self.isecak(od, self.i), vrednost, od, self.i)
        if self.uputstva:
            t.uputstva = self.uputstva
            self.uputstva = []
        self.tokeni.append(t)

    def znak(self, k=0):
        return self.z[self.i + k] if self.i + k < self.n else ''

    # ---- врсте токена ----

    def sirov_blok(self, zavrsna):
        od, z, n = self.i, self.z, self.n
        k = od
        while k < n:
            if je_slovo(z[k]):
                p = k
                while k < n and (je_slovo(z[k]) or je_cifra(z[k])):
                    k += 1
                if malo(self.isecak(p, k)) == zavrsna:
                    self.i = p
                    return self.dodaj('sirovo', od, self.isecak(od, p))
            elif je_cifra(z[k]):
                while k < n and (je_slovo(z[k]) or je_cifra(z[k])):
                    k += 1
            else:
                k += 1
        self.i = n
        self.greska(od, od + 1, 'Блок није затворен: недостаје „%s“.' % zavrsna)
        self.dodaj('sirovo', od, self.isecak(od))

    def cifre(self, osnova):
        v = n = 0
        while self.i < self.n:
            z = malo(self.z[self.i])
            if z != '_':
                c = ord(z) - 48 if je_cifra(z) else _HEKSA.get(z, 99) if osnova == 16 else 99
                if c >= osnova:
                    break
                v = v * osnova + c
                n += 1
            self.i += 1
        return v if n else None

    def broj(self):
        od = self.i
        z = self.znak()
        if z in '$%':
            self.i += 1
            v = self.cifre(16 if z == '$' else 2)
            if v is None:
                self.greska(od, self.i, 'После $ иде хексадекадни број, нпр. $FF.' if z == '$' else 'После % иде бинарни број, нпр. %1010.')
            return self.dodaj('broj', od, v or 0)
        realan = False
        v = self.cifre(10)
        if self.znak() == '.' and je_cifra(self.znak(1) or ' '):
            realan = True
            self.i += 1
            self.cifre(10)
        if self.znak() and self.znak() in 'eEеЕ':
            k = 2 if self.znak(1) in ('+', '-') else 1
            if je_cifra(self.znak(k) or ' '):
                realan = True
                self.i += k
                self.cifre(10)
        if self.znak() and je_slovo(self.znak()):
            while self.znak() and (je_slovo(self.znak()) or je_cifra(self.znak())):
                self.i += 1
            self.greska(od, self.i, '„%s“: име не сме да почне цифром.' % self.isecak(od, self.i))
            return self.dodaj('broj', od, 0)
        if realan:
            return self.dodaj('realan', od, self.isecak(od, self.i).replace('_', '').replace('е', 'e').replace('Е', 'e').replace('E', 'e'))
        self.dodaj('broj', od, v)

    def niska(self):
        od = self.i
        v = []
        while self.znak() == "'" or (self.znak() == '#' and je_cifra(self.znak(1) or ' ')):
            if self.znak() == '#':
                self.i += 1
                k = 0
                while self.znak() and je_cifra(self.znak()):
                    k = k * 10 + ord(self.znak()) - 48
                    self.i += 1
                v.append(chr(k & 0xFFFF))
                continue
            self.i += 1
            while True:
                z = self.znak()
                if z == '' or z == '\n':
                    self.greska(od, self.i, "Текст није затворен: недостаје знак ' на крају.")
                    return self.dodaj('niska', od, ''.join(v))
                self.i += 1
                if z == "'":
                    if self.znak() == "'":
                        self.i += 1
                    else:
                        break
                v.append(z)
        self.dodaj('niska', od, ''.join(v))

    def rec(self):
        od, z, n = self.i, self.z, self.n
        k = od
        while k < n and (je_slovo(z[k]) or je_cifra(z[k])):
            k += 1
        self.i = k
        r = self.isecak(od, k)
        m, p = malo(r), pismo(r)
        m = STARE_RECI.get(m, m)
        if p == 'mesano':
            lat = ', '.join([s for s in r if pismo(s) == 'latinica'])
            self.greska(od, k, '„%s“ меша ћирилицу и латиницу (латинично: %s). Напиши целу реч ћирилицом.' % (r, lat))
            return self.dodaj('ime', od, m)
        if p == 'latinica':
            return self.dodaj('cpp', od, r)
        strano = strano_slovo(r)
        if strano:
            self.greska(od, k, 'Слово „%s“ није из српске азбуке.' % strano)
        if len(m) > 1 and m.endswith('_'):
            self.greska(od, k, 'Име не сме да се заврши доњом цртом.')
        if m not in REZERVISANE:
            return self.dodaj('ime', od, m)
        self.dodaj('rec', od, m)
        if m == 'цпп':
            self.sirov_blok('крајцпп')
        elif m == 'асм':
            self.sirov_blok('крајасм')

    def komentar(self, zatvara, uvod):
        od = self.i
        k = od + uvod
        while k < self.n and not (self.z[k] == zatvara[0] and (len(zatvara) == 1 or self.isecak(k, k + 2) == zatvara)):
            k += 1
        if k >= self.n:
            self.greska(od, od + uvod, 'Коментар није затворен: недостаје ' + zatvara)
            self.i = self.n
        else:
            self.i = k + len(zatvara)
        sadrzaj = self.isecak(od + uvod, k)
        if zatvara == '}' and sadrzaj.startswith('$'):
            self.uputstvo(od, sadrzaj)
        elif self.aktivno():
            self.komentari.append((od, self.i, sadrzaj, False))

    # ---- упутства {$…} ----

    def uputstvo(self, od, sadrzaj):
        s = sadrzaj[1:].strip()
        k = 0
        while k < len(s) and je_slovo(s[k]):
            k += 1
        ime, ostatak = malo(s[:k]), s[k:].strip()
        if ime not in UPUTSTVA:
            return self.greska(od, self.i, 'Непознато упутство „%s“. Постоје: %s.' % (sadrzaj, ', '.join(UPUTSTVA)))
        if ime == 'ако':
            spolja = self.aktivno()
            return self.uslovi.append([spolja and malo(ostatak) in self.definisano, spolja, od])
        if ime in ('иначе', 'крај'):
            if not self.uslovi:
                return self.greska(od, self.i, 'Упутство {$%s} је без свог {$ако}.' % ime)
            if ime == 'крај':
                self.uslovi.pop()
            else:
                u = self.uslovi[-1]
                u[0] = u[1] and not u[0]
            return
        if not self.aktivno():
            return
        if ime == 'дефиниши':
            self.definisano.add(malo(ostatak))
            return
        if ime == 'поравнање':
            if not ostatak or [z for z in ostatak if not je_cifra(z)]:
                return self.greska(od, self.i, 'Поравнање је број бајтова, на пример {$поравнање 32}.')
            self.uputstva.append('alignas(%s)' % ostatak)
            return
        if len(ostatak) < 3 or ostatak[0] != "'" or ostatak[-1] != "'":
            return self.greska(od, self.i, "Уз {$%s} иде назив између знакова '." % ime)
        sta = ostatak[1:-1]
        if ime == 'заглавље':
            if '"' in sta or '\n' in sta:
                return self.greska(od, self.i, 'Неисправан назив заглавља.')
            if sta not in self.zaglavlja:
                self.zaglavlja.append(sta)
        elif ime == 'одељак':
            if '"' in sta or '\\' in sta:
                return self.greska(od, self.i, 'Неисправан назив одељка.')
            self.uputstva.append('__attribute__((section("%s")))' % sta)
        else:
            self.umetni(od, sta)

    def umetni(self, od, sta):
        tekst = self.ukljuci(sta) if self.ukljuci else None
        if tekst is None:
            return self.greska(od, self.i, 'Датотека „%s“ није нађена. Отвори је у другој картици.' % sta)
        if self.dubina > 8:
            return self.greska(od, self.i, 'Датотеке се међусобно укључују укруг.')
        u = Lekser(tekst, self.definisano, self.ukljuci, self.dubina + 1)
        u.sve()
        for g in u.greske:
            red = u.isecak(0, g.od).count('\n') + 1
            self.greska(od, self.i, 'У датотеци „%s“, ред %d: %s' % (sta, red, g.poruka))
        for t in u.tokeni[:-1]:
            t.od, t.do = od, self.i
            self.tokeni.append(t)
        self.definisano = u.definisano
        for h in u.zaglavlja:
            if h not in self.zaglavlja:
                self.zaglavlja.append(h)

    # ---- главна петља ----

    def sve(self):
        z, n = self.z, self.n
        while self.i < n:
            i = self.i
            c = z[i]
            if c in ' \n\t\r\ufeff\xa0':
                self.i += 1
                continue
            par = c + z[i + 1] if i + 1 < n else c
            if je_slovo(c):
                self.rec()
            elif par == '//':
                while self.i < n and z[self.i] != '\n':
                    self.i += 1
                if self.aktivno():
                    s = self.isecak(i + 2, self.i)
                    self.komentari.append((i, self.i, s[:-1] if s.endswith('\r') else s, True))
            elif c == '{':
                self.komentar('}', 1)
            elif par == '(*':
                self.komentar('*)', 2)
            elif je_cifra(c) or (c in '$%' and i + 1 < n and (je_cifra(z[i + 1]) or malo(z[i + 1]) in _HEKSA)):
                self.broj()
            elif c == "'" or (c == '#' and i + 1 < n and je_cifra(z[i + 1])):
                self.niska()
            elif par in ZNACI2:
                self.i += 2
                self.dodaj('znak', i, par)
            elif c in ZNACI1:
                self.i += 1
                self.dodaj('znak', i, c)
            else:
                self.i += 1
                tekst = "Текст се пише између знакова ' и '."
                savet = {'"': tekst, '“': tekst, '„': tekst, '!': 'Негација се пише речју „не“, а различито са <>.',
                         '&': 'Логичко и се пише речју „и“.', '|': 'Логичко или се пише речју „или“.'}.get(c, '')
                self.greska(i, self.i, ('Знак „%s“ не постоји у језику. %s' % (c, savet)).strip())
        if self.uslovi:
            u = self.uslovi[-1]
            self.uslovi = []
            self.greska(u[2], u[2] + 1, 'Недостаје {$крај} за ово {$ако}.')
        self.tokeni.append(Token('kraj', '', None, n, n))
        return self

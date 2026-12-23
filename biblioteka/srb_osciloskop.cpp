#include "srb_osciloskop.hpp"

#include <cmath>

#include "srb_izlaz.hpp"

namespace srb {

// ==== вектори, оквири и матрице ====

float duzxina_vektora(tvektor2 a) { return std::sqrt(a.h * a.h + a.u * a.u); }
float rastojanxe(tvektor2 a, tvektor2 b) { return duzxina_vektora(a - b); }
tvektor2 pravac(float stepeni) { return {std::cos(u_radijane(stepeni)), std::sin(u_radijane(stepeni))}; }
bool sadrzxi(tokvir o, tvektor2 t) {
    return t.h >= o.levo && t.h < o.levo + o.sxirina && t.u >= o.gore && t.u < o.gore + o.visina;
}
bool seku_se(tokvir a, tokvir b) {
    return a.levo < b.levo + b.sxirina && b.levo < a.levo + a.sxirina && a.gore < b.gore + b.visina && b.gore < a.gore + a.visina;
}
tmatrica pomnozxi(tmatrica a, tmatrica b) {
    return {a.a * b.a + a.c * b.b, a.b * b.a + a.d * b.b, a.a * b.c + a.c * b.d, a.b * b.c + a.d * b.d,
            a.a * b.dh + a.c * b.du + a.dh, a.b * b.dh + a.d * b.du + a.du};
}

// ==== поглед ====

void tpogled::napravi(float sredisxte_h, float sredisxte_u, float sxirina, float visina) {
    *this = tpogled();
    postavi_sredisxte(sredisxte_h, sredisxte_u);
    postavi_velicxinu(sxirina, visina);
}
tmatrica tpogled::matrica() {
    const float k = std::cos(u_radijane(ugao_)), s = std::sin(u_radijane(ugao_));
    const float rx = 2.0f / sx_, ry = 2.0f / vi_;
    const tmatrica m = {k * rx, -s * ry, s * rx, k * ry, 0, 0};
    const tvektor2 c = preslika(m, {sh_, su_});
    return {m.a, m.b, m.c, m.d, -c.h, -c.u};
}

// ==== списак потеза једне слике ====
//
// Цртање само памти потезе, већ у јединицама DAC-а. Тек „прикажи“ од њих прави
// функције х(т) и у(т). DAC са укљученим појачавачем не достиже 0 V и 3.3 V,
// па се користи опсег од око 0.2 V до 3.1 V, где је излаз праволинијски.

constexpr float DAC_SREDINA = 2048.0f;
constexpr float DAC_POLA = 1792.0f;
constexpr int NAJVISE_POTEZA = 2048;
constexpr int UZORAKA_PO_SKOKU = 2;     // да се зрак смири на почетку новог потеза
constexpr float TEZINA_TACKE = 40.0f;   // тачка светли као дуж дужине 40 корака DAC-а

struct potez {
    uint16_t x1, y1, x2, y2;
    float tezina;  // дужина пута сјај: сразмерно њој потез добија време
    bool skok;     // зрак мора да пређе са краја претходног потеза
};
static potez potezi[NAJVISE_POTEZA];
static int broj_poteza = 0;
static int najmanje_uzoraka = 0;  // без ичега изнад једног узорка по потезу
static float ukupna_tezina = 0;
static uint16_t baferi[2][2][najvisxe_uzoraka];  // [бафер][оса][узорак]

static void isprazni_poteze() {
    broj_poteza = 0;
    najmanje_uzoraka = 0;
    ukupna_tezina = 0;
}
static void upisi_potez(uint16_t x1, uint16_t y1, uint16_t x2, uint16_t y2, float tezina) {
    if (broj_poteza == NAJVISE_POTEZA) return;
    bool skok = true;
    if (broj_poteza) {
        const potez& p = potezi[broj_poteza - 1];
        skok = p.x2 != x1 || p.y2 != y1;
    }
    const int cena = 1 + (skok ? UZORAKA_PO_SKOKU : 0);
    if (najmanje_uzoraka + cena > najvisxe_uzoraka) return;  // слика је пуна
    potezi[broj_poteza++] = {x1, y1, x2, y2, tezina, skok};
    najmanje_uzoraka += cena;
    ukupna_tezina += tezina;
}

// ==== платно ====

void tplatno::postavi_velicinu(float sirina, float visina) {
    sirina_ = sirina;
    visina_ = visina;
    postavi_ceo_pogled();
}
void tplatno::obrisxi() {
    isprazni_poteze();
    nivo_ = 0;
    sjaj_ = 1;
}
void tplatno::postavi_pogled(tpogled& pogled) {
    nivoi_[0] = pogled.matrica();
    nivo_ = 0;
}
void tplatno::postavi_ceo_pogled() {
    tpogled p;
    p.napravi(sirina_ / 2, visina_ / 2, sirina_, visina_);
    postavi_pogled(p);
}
void tplatno::gurni_matricu(tmatrica m) {
    if (nivo_ + 1 < NIVOA) nivoi_[nivo_ + 1] = pomnozxi(nivoi_[nivo_], m);
    nivo_++;  // броји и преко границе, да би „врати_матрицу“ остало упарено
}
void tplatno::vrati_matricu() { if (nivo_ > 0) nivo_--; }

void tplatno::pomeri_pero(float h, float u) { pero_ = preslika(nivoi_[nivo_ < NIVOA ? nivo_ : NIVOA - 1], {h, u}); }
void tplatno::povuci_do(float h, float u) {
    const tvektor2 od = pero_;
    pomeri_pero(h, u);
    dodaj_duz(od, pero_, false);
}
void tplatno::linija(float h1, float u1, float h2, float u2) {
    pomeri_pero(h1, u1);
    povuci_do(h2, u2);
}
void tplatno::tacxka(float h, float u) {
    pomeri_pero(h, u);
    dodaj_duz(pero_, pero_, true);
}

// Одсеца дуж на ивице екрана (Лијанг–Барски) и уписује је.
void tplatno::dodaj_duz(tvektor2 a, tvektor2 b, bool tacka) {
    if (sjaj_ <= 0) return;
    const float dx = b.h - a.h, dy = b.u - a.u;
    float t0 = 0, t1 = 1;
    const float p[4] = {-dx, dx, -dy, dy}, q[4] = {a.h + 1, 1 - a.h, a.u + 1, 1 - a.u};
    for (int i = 0; i < 4; i++) {
        if (p[i] == 0) {
            if (!(q[i] >= 0)) return;  // и кад је координата NaN
            continue;
        }
        const float r = q[i] / p[i];
        if (p[i] < 0) { if (r > t0) t0 = r; } else if (r < t1) t1 = r;
    }
    if (!(t0 <= t1)) return;
    // Иста размера на обе осе: шира страна екрана узима цео опсег.
    const float veca = sirina_ > visina_ ? sirina_ : visina_;
    const float kx = DAC_POLA * sirina_ / veca, ky = DAC_POLA * visina_ / veca;
    const auto dac = [](float v) { return static_cast<uint16_t>(v + 0.5f); };
    const uint16_t x1 = dac(DAC_SREDINA + (a.h + t0 * dx) * kx), y1 = dac(DAC_SREDINA - (a.u + t0 * dy) * ky);
    const uint16_t x2 = dac(DAC_SREDINA + (a.h + t1 * dx) * kx), y2 = dac(DAC_SREDINA - (a.u + t1 * dy) * ky);
    if (tacka) return upisi_potez(x1, y1, x2, y2, TEZINA_TACKE * sjaj_);
    if (x1 == x2 && y1 == y2) return;
    const float ddx = static_cast<float>(x2) - x1, ddy = static_cast<float>(y2) - y1;
    upisi_potez(x1, y1, x2, y2, std::sqrt(ddx * ddx + ddy * ddy) * sjaj_);
}

// ==== слика: две функције времена ====

static float vrednost_funkcije(const uint16_t* f, int n, float t) {
    if (n == 0) return 0;
    t -= std::floor(t);
    const float m = t * static_cast<float>(n);
    int i = static_cast<int>(m);
    if (i >= n) i = n - 1;
    const float a = f[i], b = f[i + 1 < n ? i + 1 : 0];
    return (a + (b - a) * (m - static_cast<float>(i))) * (3.3f / 4095.0f);
}
float tslika::h(float t) { return vrednost_funkcije(x_, n_, t); }
float tslika::u(float t) { return vrednost_funkcije(y_, n_, t); }

// Дели време једног проласка на потезе. Сваки потез добија број узорака сразмеран
// својој тежини, па је сјај свуда једнак без обзира на дужину линија.
static int napravi_funkcije(uint16_t* x, uint16_t* y, int trazeno) {
    const bool prazna = broj_poteza == 0;
    if (prazna) {
        // Непомичан зрак би могао да прогори екран, зато празна слика прати ивицу.
        const uint16_t a = static_cast<uint16_t>(DAC_SREDINA - DAC_POLA), b = static_cast<uint16_t>(DAC_SREDINA + DAC_POLA);
        upisi_potez(a, a, b, a, 1);
        upisi_potez(b, a, b, b, 1);
        upisi_potez(b, b, a, b, 1);
        upisi_potez(a, b, a, a, 1);
    }
    const int n = najmanje_uzoraka > trazeno ? najmanje_uzoraka : trazeno;
    const float po_tezini = ukupna_tezina > 0 ? static_cast<float>(n - najmanje_uzoraka) / ukupna_tezina : 0;
    int j = 0, podeljeno = 0;
    float zbir = 0;
    for (int i = 0; i < broj_poteza; i++) {
        const potez& p = potezi[i];
        if (p.skok) for (int k = 0; k < UZORAKA_PO_SKOKU; k++) { x[j] = p.x1; y[j++] = p.y1; }
        zbir += p.tezina;
        int dovde = i + 1 == broj_poteza ? n - najmanje_uzoraka : static_cast<int>(zbir * po_tezini + 0.5f);
        if (dovde > n - najmanje_uzoraka) dovde = n - najmanje_uzoraka;
        if (dovde < podeljeno) dovde = podeljeno;
        const int m = 1 + dovde - podeljeno;
        podeljeno = dovde;
        const float kx = (static_cast<float>(p.x2) - p.x1) / static_cast<float>(m);
        const float ky = (static_cast<float>(p.y2) - p.y1) / static_cast<float>(m);
        for (int k = 1; k <= m; k++) {
            x[j] = static_cast<uint16_t>(static_cast<float>(p.x1) + kx * static_cast<float>(k) + 0.5f);
            y[j++] = static_cast<uint16_t>(static_cast<float>(p.y1) + ky * static_cast<float>(k) + 0.5f);
        }
    }
    if (prazna) isprazni_poteze();
    return j;
}

// ==== осцилоскоп ====

static void osvezi_dugmad();
#ifdef HAL_TIM_MODULE_ENABLED
void osvezi_zvucnike();
#endif

void tosciloskop::napravi(int32_t sxirina, int32_t visina) {
    postavi_velicinu(static_cast<float>(sxirina < 1 ? 1 : sxirina), static_cast<float>(visina < 1 ? 1 : visina));
    obrisxi();
    izlaz_pokreni(static_cast<uint32_t>(u_sekundi_));
    otvoren_ = true;
    poslednja_mks_ = mikrosekunde();
}
void tosciloskop::zatvori() {
    izlaz_zaustavi();
    otvoren_ = false;
}
void tosciloskop::postavi_uzorkovanxe(int32_t po_slici, int32_t u_sekundi) {
    po_slici_ = po_slici < 256 ? 256 : po_slici > najvisxe_uzoraka ? static_cast<int>(najvisxe_uzoraka) : static_cast<int>(po_slici);
    u_sekundi_ = u_sekundi < 10000 ? 10000 : u_sekundi > 1000000 ? 1000000 : static_cast<int>(u_sekundi);
    if (otvoren_) izlaz_pokreni(static_cast<uint32_t>(u_sekundi_));
}
float tosciloskop::osvezxavanxe() { return static_cast<float>(u_sekundi_) / static_cast<float>(slika_.n_ ? slika_.n_ : po_slici_); }

void tosciloskop::prikazxi() {
    osvezi_dugmad();
#ifdef HAL_TIM_MODULE_ENABLED
    osvezi_zvucnike();
#endif
    if (!otvoren_) return;
    izlaz_sacekaj_zamenu();
    const int b = zadnji_bafer_;
    zadnji_bafer_ ^= 1;
    slika_.n_ = napravi_funkcije(baferi[b][0], baferi[b][1], po_slici_);
    slika_.x_ = baferi[b][0];
    slika_.y_ = baferi[b][1];
    izlaz_prikazi(slika_.x_, slika_.y_, slika_.n_);
    if (period_mks_) {
        while (mikrosekunde() - poslednja_mks_ < period_mks_) {}
        // Ако игра касни више од једне слике, не покушава да је надокнади.
        poslednja_mks_ = mikrosekunde() - poslednja_mks_ < 2 * period_mks_ ? poslednja_mks_ + period_mks_ : mikrosekunde();
    }
}

// ==== дугмад и догађаји ====

constexpr uint32_t SMIRIVANJE_MS = 10;  // дугме при притиску накратко „трепери“
struct stanje_dugmeta {
    tpin pin;
    bool aktivno, povezano, pritisnuto;
    uint32_t promena;
};
static stanje_dugmeta dugmad[8];
static tdogadxaj red_dogadjaja[16];
static int red_od = 0, red_broj = 0;

void povezxi_dugme(tdugme dugme, tpin pin, bool aktivno) {
    rezxim_pina(pin, aktivno ? rpulazdole : rpulazgore);
    dugmad[dugme] = {pin, aktivno, true, false, 0};
}
static void osvezi_dugmad() {
    if (!dugmad[dplavo].povezano) povezxi_dugme(dplavo, plavo_dugme, true);
    const uint32_t sad = milisekunde();
    for (int i = 0; i < 8; i++) {
        stanje_dugmeta& d = dugmad[i];
        if (!d.povezano) continue;
        const bool p = stanxe_pina(d.pin) == d.aktivno;
        if (p == d.pritisnuto || sad - d.promena < SMIRIVANJE_MS) continue;
        d.pritisnuto = p;
        d.promena = sad;
        if (red_broj < 16) red_dogadjaja[(red_od + red_broj++) % 16] = {p ? dgpritisnuto : dgotpusxteno, static_cast<tdugme>(i)};
    }
}
bool dugme_pritisnuto(tdugme dugme) {
    osvezi_dugmad();
    return dugmad[dugme].pritisnuto;
}
bool tosciloskop::uzmi_dogadxaj(tdogadxaj& dogadxaj) {
    if (red_broj == 0) osvezi_dugmad();
    if (red_broj == 0) {
        dogadxaj = {dgnema, dlevo};
        return false;
    }
    dogadxaj = red_dogadjaja[red_od];
    red_od = (red_od + 1) % 16;
    red_broj--;
    return true;
}

// ==== предмети ====

void tpreobraziv::postavi_rotaciju(float stepeni) { ugao_ = stepeni - 360.0f * std::floor(stepeni / 360.0f); }
tmatrica tpreobraziv::matrica() {
    const float k = std::cos(u_radijane(ugao_)), s = std::sin(u_radijane(ugao_));
    const tmatrica m = {k * razmera_.h, s * razmera_.h, -s * razmera_.u, k * razmera_.u, 0, 0};
    const tvektor2 o = preslika(m, oslonac_);
    return {m.a, m.b, m.c, m.d, polozaj_.h - o.h, polozaj_.u - o.u};
}
tpreobraziv::okruzenje::okruzenje(tplatno& platno, tpreobraziv& predmet) : p(platno), stari_sjaj(platno.trenutni_sjaj()) {
    p.gurni_matricu(predmet.matrica());
    p.postavi_sjaj(stari_sjaj * predmet.sjaj_);
}
tpreobraziv::okruzenje::~okruzenje() {
    p.vrati_matricu();
    p.postavi_sjaj(stari_sjaj);
}
static void prosiri(tokvir& o, tvektor2 t, bool prva) {  // док се рачуна, sxirina и visina су десна и доња ивица
    if (prva) { o = {t.h, t.u, t.h, t.u}; return; }
    if (t.h < o.levo) o.levo = t.h;
    if (t.u < o.gore) o.gore = t.u;
    if (t.h > o.sxirina) o.sxirina = t.h;
    if (t.u > o.visina) o.visina = t.u;
}
static tokvir zavrsi(tokvir o) { return {o.levo, o.gore, o.sxirina - o.levo, o.visina - o.gore}; }

tokvir toblik::granice() {
    const tmatrica m = matrica();
    tokvir o = {0, 0, 0, 0};
    for (int i = 0, n = broj_tacxaka(); i < n; i++) prosiri(o, preslika(m, teme(i)), i == 0);
    return zavrsi(o);
}
void toblik::iscrtaj(tplatno& platno) {
    const int n = broj_tacxaka();
    if (n < 2) return;
    okruzenje ok(platno, *this);
    const tvektor2 prvo = teme(0);
    platno.pomeri_pero(prvo.h, prvo.u);
    for (int i = 1; i < n; i++) {
        const tvektor2 t = teme(i);
        platno.povuci_do(t.h, t.u);
    }
    if (n > 2) platno.povuci_do(prvo.h, prvo.u);
}

tvektor2 tkrug::teme(int32_t mesto) {
    const float ugao = 2.0f * pi * static_cast<float>(mesto) / static_cast<float>(n_) - pi / 2.0f;  // прво теме је горе
    return {r_ * std::cos(ugao), r_ * std::sin(ugao)};
}
tvektor2 tpravougaonik::teme(int32_t mesto) {
    return {mesto == 1 || mesto == 2 ? velicina_.h : 0.0f, mesto >= 2 ? velicina_.u : 0.0f};
}

void tniztemena::iscrtaj(tplatno& platno) {
    okruzenje ok(platno, *this);
    if (vrsta_ == vctacxke) {
        for (int i = 0; i < n_; i++) platno.tacxka(t_[i].h, t_[i].u);
        return;
    }
    for (int i = 0; i < n_; i++) {
        if (i == 0 || (vrsta_ == vcduzxi && i % 2 == 0)) platno.pomeri_pero(t_[i].h, t_[i].u);
        else platno.povuci_do(t_[i].h, t_[i].u);
    }
    if (vrsta_ == vczatvorena && n_ > 2) platno.povuci_do(t_[0].h, t_[0].u);
}

void tkriva::napravi(tfunkcija fh, tfunkcija fu, float od_t, float do_t, int32_t tacxaka) {
    fh_ = fh;
    fu_ = fu;
    od_ = od_t;
    do_ = do_t;
    n_ = tacxaka < 2 ? 2 : tacxaka > 1024 ? 1024 : static_cast<int>(tacxaka);
}
void tkriva::iscrtaj(tplatno& platno) {
    if (!fh_ || !fu_) return;
    okruzenje ok(platno, *this);
    for (int i = 0; i < n_; i++) {
        const float t = od_ + (do_ - od_) * static_cast<float>(i) / static_cast<float>(n_ - 1);
        if (i == 0) platno.pomeri_pero(fh_(t), fu_(t));
        else platno.povuci_do(fh_(t), fu_(t));
    }
}

tokvir tslicxica::granice() {
    const tmatrica m = matrica();
    tokvir o = {0, 0, 0, 0};
    for (int i = 0; i < n_; i++) prosiri(o, preslika(m, {p_[i].h, p_[i].u}), i == 0);
    return zavrsi(o);
}
void tslicxica::iscrtaj(tplatno& platno) {
    okruzenje ok(platno, *this);
    platno.pomeri_pero(0, 0);
    for (int i = 0; i < n_; i++) {
        if (p_[i].vuci) platno.povuci_do(p_[i].h, p_[i].u);
        else platno.pomeri_pero(p_[i].h, p_[i].u);
    }
}

// ==== текст ====

constexpr float SLOVO_U = 6.0f;      // висина слова у мрежи
constexpr float RAZMAK_SLOVA = 2.0f;
constexpr float SIRINA_RAZMAKA = 2.0f;
constexpr float VISINA_REDA = 10.0f;

static float sirina_znaka(const char* p) {
    int najvise = 0;
    for (; *p; p++) {
        if (*p == ' ') continue;
        if (*p - '0' > najvise) najvise = *p - '0';
        p++;  // прескочи у
    }
    return static_cast<float>(najvise);
}
// Мери текст и, ако је платно задато, црта га. Враћа ширину и висину у мрежи.
static tvektor2 obidji_tekst(const tniska<128>& s, float k, tplatno* platno) {
    float x = 0, y = 0, najsire = 0;
    for (int i = 0; i < s.duzxina; i++) {
        const char16_t z = s.znaci[i];
        if (z == u'\n') { x = 0; y += VISINA_REDA; continue; }
        if (z < u' ') continue;
        if (z == u' ') { x += SIRINA_RAZMAKA + RAZMAK_SLOVA; continue; }
        int kvacica;
        const char* p = potezi_znaka(z, kvacica);
        const float sirina = sirina_znaka(p);
        if (platno) {
            bool spusteno = false;
            for (; *p; p++) {
                if (*p == ' ') { spusteno = false; continue; }
                const float px = (x + static_cast<float>(p[0] - '0')) * k, py = (y + static_cast<float>(p[1] - '0')) * k;
                if (spusteno) platno->povuci_do(px, py); else platno->pomeri_pero(px, py);
                spusteno = true;
                p++;
            }
            if (kvacica == 1) {
                platno->linija((x + 1) * k, (y - 2) * k, (x + 2) * k, (y - 1) * k);
                platno->povuci_do((x + 3) * k, (y - 2) * k);
            } else if (kvacica == 2) platno->linija((x + 2) * k, (y - 1) * k, (x + 3) * k, (y - 2) * k);
        }
        x += sirina;
        if (x > najsire) najsire = x;
        x += RAZMAK_SLOVA;
    }
    return {najsire, y + SLOVO_U};
}
float ttekst::sxirina() { return obidji_tekst(s_, 1, nullptr).h * slovo_ / SLOVO_U; }
tokvir ttekst::granice() {
    const tvektor2 v = obidji_tekst(s_, 1, nullptr) * (slovo_ / SLOVO_U);
    const tmatrica m = matrica();
    tokvir o = {0, 0, 0, 0};
    const tvektor2 uglovi[4] = {{0, 0}, {v.h, 0}, v, {0, v.u}};
    for (int i = 0; i < 4; i++) prosiri(o, preslika(m, uglovi[i]), i == 0);
    return zavrsi(o);
}
void ttekst::iscrtaj(tplatno& platno) {
    okruzenje ok(platno, *this);
    obidji_tekst(s_, slovo_ / SLOVO_U, &platno);
}

// ==== сат, џојстик и звучник ====

float tsat::ponovo() {
    const uint32_t sad = mikrosekunde();
    const float t = static_cast<float>(sad - pocetak_) * 1e-6f;
    pocetak_ = sad;
    return t;
}

void tdyojstik::napravi(tpin pin_h, tpin pin_u) {
    ph_ = pin_h;
    pu_ = pin_u;
    int32_t zh = 0, zu = 0;
    for (int i = 0; i < 16; i++) { zh += cxitaj_analogno(ph_); zu += cxitaj_analogno(pu_); }
    ch_ = static_cast<float>(zh) / 16.0f;
    cu_ = static_cast<float>(zu) / 16.0f;
}
float tdyojstik::osa(tpin pin, float sredina) {
    const float v = static_cast<float>(cxitaj_analogno(pin)) - sredina;
    const float opseg = v < 0 ? sredina : 4095.0f - sredina;
    const float p = opseg > 1 ? ogranicxi(v / opseg * 100.0f, -100.0f, 100.0f) : 0.0f;
    return std::fabs(p) < mrtva_ ? 0.0f : p;
}

#ifdef HAL_TIM_MODULE_ENABLED
static tzvucxnik* prvi_zvucnik = nullptr;

void tzvucxnik::napravi(TIM_HandleTypeDef& tajmer, uint32_t kanal) {
    izlaz_.napravi(tajmer, kanal);
    izlaz_.postavi_ispunu(0.5f);
    if (!upisan_) { sledeci_ = prvi_zvucnik; prvi_zvucnik = this; upisan_ = true; }
}
void tzvucxnik::sviraj(float frekvencija, uint32_t trajanxe_ms) {
    izlaz_.postavi_frekvenciju(frekvencija);
    if (!svira_) izlaz_.kreni();
    svira_ = true;
    pocetak_ = milisekunde();
    trajanje_ = trajanxe_ms;
}
void tzvucxnik::cyuti() {
    if (svira_) izlaz_.stani();
    svira_ = false;
}
bool tzvucxnik::svira() {
    if (svira_ && milisekunde() - pocetak_ >= trajanje_) cyuti();
    return svira_;
}
void osvezi_zvucnike() { for (tzvucxnik* z = prvi_zvucnik; z; z = z->sledeci_) z->svira(); }
#endif

}  // namespace srb

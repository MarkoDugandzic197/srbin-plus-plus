// Овако преводилац треба да преведе primeri/04-астероиди.срб.
// Написано је руком, по правилима из dokumentacija/prevod-u-cpp.md, и служи као
// узор за преводилац и као провера да је језик заиста преводив. Проверава се у
// testovi/biblioteka.test.js.
#include "srb_osciloskop.hpp"

namespace program {

constexpr int32_t sxirina = 800;
constexpr int32_t visina = 600;
constexpr int32_t najvisxe_stena = 24;
constexpr int32_t najvisxe_metaka = 6;
constexpr srb::niz<srb::tpotez, 0, 4> crtezx_broda = {{
    {18, 0, false},
    {-12, -11, true},
    {-6, 0, true},
    {-12, 11, true},
    {18, 0, true}}};

class tletecyi : public srb::tcrtlxivo {
protected:
    srb::tvektor2 mesto{}, brzina{};
    float ugao{};
public:
    bool zxiv{};
    void leti(float dt);
    virtual float poluprecxnik();
    bool sudar(tletecyi& drugi);
};

class tstena : public tletecyi {
    srb::tmnogougao oblik{};
    int32_t velicxina{};
    float okretanxe{};
public:
    void napravi(float h, float u, int32_t velika);
    float poluprecxnik() override;
    void iscrtaj(srb::tplatno& platno) override;
    int32_t kolika() { return velicxina; }
    srb::tvektor2 gde() { return mesto; }
};

class tmetak : public tletecyi {
public:
    float ostalo{};
    void ispali(srb::tvektor2 odakle, float stepeni);
    float poluprecxnik() override;
    void iscrtaj(srb::tplatno& platno) override;
};

class tbrod : public tletecyi {
    srb::tslicxica slicxica{};
    bool pogon{};
public:
    void napravi();
    void upravlxaj(float dt);
    void pucaj();
    float poluprecxnik() override;
    void iscrtaj(srb::tplatno& platno) override;
};

static srb::tosciloskop osc{};
static tbrod brod{};
static srb::niz<tstena, 1, najvisxe_stena> stene{};
static srb::niz<tmetak, 1, najvisxe_metaka> meci{};
static int32_t poeni{}, zxivoti{};

void tletecyi::leti(float dt) {
    mesto = mesto + brzina * dt;
    if (mesto.h < 0) mesto.h += sxirina; else if (mesto.h >= sxirina) mesto.h -= sxirina;
    if (mesto.u < 0) mesto.u += visina; else if (mesto.u >= visina) mesto.u -= visina;
}
float tletecyi::poluprecxnik() {
    float rezultat{};
    rezultat = 10;
    return rezultat;
}
bool tletecyi::sudar(tletecyi& drugi) {
    bool rezultat{};
    rezultat = zxiv && drugi.zxiv && (srb::rastojanxe(mesto, drugi.mesto) < poluprecxnik() + drugi.poluprecxnik());
    return rezultat;
}

void tstena::napravi(float h, float u, int32_t velika) {
    float r{};
    zxiv = true;
    velicxina = velika;
    mesto = srb::vektor(h, u);
    brzina = srb::pravac(srb::slucxajan(360)) * (30 + srb::slucxajan(40) + 25 * (3 - velika));
    ugao = 0;
    okretanxe = srb::slucxajan(120) - 60;
    oblik.napravi(9);
    for (int32_t n = 0, n_do = 8; n <= n_do; n++) {
        r = poluprecxnik() * (0.75f + 0.4f * srb::rslucxajan());
        oblik.postavi_teme(n, r * srb::kos(n * 2 * srb::pi / 9), r * srb::sin(n * 2 * srb::pi / 9));
    }
}
float tstena::poluprecxnik() {
    float rezultat{};
    rezultat = 16 * velicxina;
    return rezultat;
}
void tstena::iscrtaj(srb::tplatno& platno) {
    ugao += okretanxe / 60;
    oblik.postavi_rotaciju(ugao);
    oblik.postavi_polozxaj(mesto.h, mesto.u);
    platno.nacrtaj(oblik);
}

void tmetak::ispali(srb::tvektor2 odakle, float stepeni) {
    zxiv = true;
    ostalo = 1.1f;
    mesto = odakle + srb::pravac(stepeni) * 20;
    brzina = srb::pravac(stepeni) * 480;
}
float tmetak::poluprecxnik() {
    float rezultat{};
    rezultat = 2;
    return rezultat;
}
void tmetak::iscrtaj(srb::tplatno& platno) {
    platno.tacxka(mesto.h, mesto.u);
}

void tbrod::napravi() {
    zxiv = true;
    mesto = srb::vektor(static_cast<float>(sxirina) / 2, static_cast<float>(visina) / 2);
    brzina = srb::vektor(0, 0);
    ugao = -90;
    pogon = false;
    slicxica.napravi(crtezx_broda);
}
void tbrod::upravlxaj(float dt) {
    if (srb::dugme_pritisnuto(srb::dlevo)) ugao -= 200 * dt;
    if (srb::dugme_pritisnuto(srb::ddesno)) ugao += 200 * dt;
    pogon = srb::dugme_pritisnuto(srb::da);
    if (pogon) brzina = brzina + srb::pravac(ugao) * (260 * dt);
    brzina = brzina * (1 - 0.4f * dt);
}
void tbrod::pucaj() {
    for (int32_t k = 1, k_do = najvisxe_metaka; k <= k_do; k++)
        if (!meci[k].zxiv) {
            meci[k].ispali(mesto, ugao);
            return;
        }
}
float tbrod::poluprecxnik() {
    float rezultat{};
    rezultat = 11;
    return rezultat;
}
void tbrod::iscrtaj(srb::tplatno& platno) {
    slicxica.postavi_polozxaj(mesto.h, mesto.u);
    slicxica.postavi_rotaciju(ugao);
    platno.nacrtaj(slicxica);
    if (pogon) {
        platno.gurni_matricu(slicxica.matrica());
        platno.linija(-8, -4, -16 - srb::slucxajan(10), 0);
        platno.povuci_do(-8, 4);
        platno.vrati_matricu();
    }
}

static void dodaj_stenu(float h, float u, int32_t velicxina) {
    for (int32_t k = 1, k_do = najvisxe_stena; k <= k_do; k++)
        if (!stene[k].zxiv) {
            stene[k].napravi(h, u, velicxina);
            return;
        }
}
static void razbij(tstena& stena) {
    stena.zxiv = false;
    switch (stena.kolika()) {
        case 3: poeni += 20; break;
        case 2: poeni += 50; break;
        case 1: poeni += 100; break;
    }
    if (stena.kolika() > 1) {
        dodaj_stenu(stena.gde().h + 5, stena.gde().u, stena.kolika() - 1);
        dodaj_stenu(stena.gde().h - 5, stena.gde().u, stena.kolika() - 1);
    }
}
static void novi_talas() {
    for (int32_t k = 1, k_do = 4; k <= k_do; k++) dodaj_stenu(srb::slucxajan(200) - 100, srb::slucxajan(visina), 3);
}
static void nova_igra() {
    for (int32_t k = 1, k_do = najvisxe_stena; k <= k_do; k++) stene[k].zxiv = false;
    for (int32_t k = 1, k_do = najvisxe_metaka; k <= k_do; k++) meci[k].zxiv = false;
    poeni = 0;
    zxivoti = 3;
    brod.napravi();
    novi_talas();
}
static void pomeri_sve(float dt) {
    int32_t zxivih{};
    brod.upravlxaj(dt);
    brod.leti(dt);
    for (int32_t m = 1, m_do = najvisxe_metaka; m <= m_do; m++) {
        auto& sa1 = meci[m];
        if (sa1.zxiv) {
            sa1.leti(dt);
            sa1.ostalo -= dt;
            if (sa1.ostalo <= 0) sa1.zxiv = false;
        }
    }
    zxivih = 0;
    for (int32_t k = 1, k_do = najvisxe_stena; k <= k_do; k++) {
        if (!stene[k].zxiv) continue;
        zxivih += 1;
        stene[k].leti(dt);
        for (int32_t m = 1, m_do = najvisxe_metaka; m <= m_do; m++)
            if (meci[m].sudar(stene[k])) {
                meci[m].zxiv = false;
                razbij(stene[k]);
                break;
            }
        if (brod.sudar(stene[k])) {
            zxivoti -= 1;
            razbij(stene[k]);
            brod.napravi();
        }
    }
    if (zxivih == 0) novi_talas();
    if (zxivoti == 0) nova_igra();
}

static srb::ttekst natpis{};
static srb::tdogadxaj dogadxaj{};
static srb::tsat sat{};

}  // namespace program

extern "C" void srbin_glavni() {
    using namespace program;
    osc.napravi(sxirina, visina);
    osc.postavi_ogranicxenxe_slika(60);
    srb::povezxi_dugme(srb::dlevo, srb::d2);
    srb::povezxi_dugme(srb::ddesno, srb::d3);
    srb::povezxi_dugme(srb::da, srb::d4);
    srb::povezxi_dugme(srb::db, srb::d5);
    natpis.napravi(u"", 30);
    natpis.postavi_polozxaj(20, 20);
    nova_igra();
    do {
        while (osc.uzmi_dogadxaj(dogadxaj))
            if (dogadxaj.vrsta == srb::dgpritisnuto) switch (dogadxaj.dugme) {
                case srb::db: brod.pucaj(); break;
                case srb::dplavo: nova_igra(); break;
                default: break;
            }
        pomeri_sve(srb::rmanxi(sat.ponovo(), 0.05f));
        osc.obrisxi();
        osc.nacrtaj(brod);
        for (int32_t k = 1, k_do = najvisxe_stena; k <= k_do; k++) if (stene[k].zxiv) osc.nacrtaj(stene[k]);
        for (int32_t k = 1, k_do = najvisxe_metaka; k <= k_do; k++) if (meci[k].zxiv) osc.nacrtaj(meci[k]);
        natpis.postavi_nisku(srb::u_nisku(poeni) + u"   животи " + srb::u_nisku(zxivoti));
        osc.nacrtaj(natpis);
        osc.prikazxi();
    } while (osc.otvoren());
}

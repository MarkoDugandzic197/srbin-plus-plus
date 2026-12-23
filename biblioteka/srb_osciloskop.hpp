// Србин++: цртање на аналогном осцилоскопу. Одговара модулу moduli/осцилоскоп.срб.
// Овај део не зависи од плоче: ради и на рачунару, где га проверавају тестови.
#pragma once
#include "srb_ploca.hpp"

namespace srb {

constexpr int32_t najvisxe_uzoraka = 4096;
constexpr int32_t najvisxe_temena_mnogougla = 32;
constexpr int32_t najvisxe_temena_niza = 128;

struct tvektor2 { float h, u; };
struct tokvir { float levo, gore, sxirina, visina; };
struct tmatrica { float a, b, c, d, dh, du; };
struct tpotez { float h, u; bool vuci; };
using tfunkcija = float (*)(float);

enum tdugme { dlevo, ddesno, dgore, ddole, da, db, dstart, dplavo };
enum tvrstadogadxaja { dgnema, dgpritisnuto, dgotpusxteno };
struct tdogadxaj { tvrstadogadxaja vrsta; tdugme dugme; };
enum tvrstacrtanxa { vctacxke, vcduzxi, vcizlomlxena, vczatvorena };

// ---- вектори, оквири и матрице ----

inline tvektor2 vektor(float h, float u) { return {h, u}; }
inline tokvir okvir(float levo, float gore, float sxirina, float visina) { return {levo, gore, sxirina, visina}; }
inline tvektor2 operator+(tvektor2 a, tvektor2 b) { return {a.h + b.h, a.u + b.u}; }
inline tvektor2 operator-(tvektor2 a, tvektor2 b) { return {a.h - b.h, a.u - b.u}; }
inline tvektor2 operator*(tvektor2 a, float k) { return {a.h * k, a.u * k}; }
float duzxina_vektora(tvektor2 a);
float rastojanxe(tvektor2 a, tvektor2 b);
tvektor2 pravac(float stepeni);
bool sadrzxi(tokvir o, tvektor2 tacxka);
bool seku_se(tokvir a, tokvir b);
inline tmatrica jedinicxna() { return {1, 0, 0, 1, 0, 0}; }
tmatrica pomnozxi(tmatrica a, tmatrica b);
inline tvektor2 preslika(tmatrica m, tvektor2 t) { return {m.a * t.h + m.c * t.u + m.dh, m.b * t.h + m.d * t.u + m.du}; }

class tplatno;

class tcrtlxivo {
public:
    virtual ~tcrtlxivo() = default;
    virtual void iscrtaj(tplatno& platno) = 0;
};

class tpogled {
    float sh_ = 0, su_ = 0, sx_ = 2, vi_ = 2, ugao_ = 0;
public:
    void napravi(float sredisxte_h, float sredisxte_u, float sxirina, float visina);
    void postavi_sredisxte(float h, float u) { sh_ = h; su_ = u; }
    void pomeri(float dh, float du) { sh_ += dh; su_ += du; }
    void postavi_velicxinu(float sxirina, float visina) { sx_ = sxirina; vi_ = visina; }
    void uvecyaj_pogled(float cxinilac) { sx_ *= cxinilac; vi_ *= cxinilac; }
    void postavi_rotaciju(float stepeni) { ugao_ = stepeni; }
    tvektor2 sredisxte() { return {sh_, su_}; }
    tvektor2 velicxina() { return {sx_, vi_}; }
    tmatrica matrica();
};

class tplatno {
    static constexpr int NIVOA = 9;
    tmatrica nivoi_[NIVOA];    // [0] је сам поглед, а сваки следећи већ садржи претходне
    int nivo_ = 0;
    float sirina_ = 2, visina_ = 2;
    float sjaj_ = 1;
    tvektor2 pero_ = {0, 0};   // у координатама погледа, од -1 до 1
    void dodaj_duz(tvektor2 a, tvektor2 b, bool tacka);
protected:
    void postavi_velicinu(float sirina, float visina);
public:
    virtual ~tplatno() = default;
    void obrisxi();
    void nacrtaj(tcrtlxivo& predmet) { predmet.iscrtaj(*this); }
    void pomeri_pero(float h, float u);
    void povuci_do(float h, float u);
    void linija(float h1, float u1, float h2, float u2);
    void tacxka(float h, float u);
    void postavi_sjaj(float sjaj) { sjaj_ = ogranicxi(sjaj, 0.0f, 7.9f); }
    void gurni_matricu(tmatrica m);
    void vrati_matricu();
    void postavi_pogled(tpogled& pogled);
    void postavi_ceo_pogled();
    float sxirina() { return sirina_; }
    float visina() { return visina_; }
    float trenutni_sjaj() const { return sjaj_; }
};

class tslika {
    friend class tosciloskop;
    const uint16_t* x_ = nullptr;
    const uint16_t* y_ = nullptr;
    int n_ = 0;
public:
    float h(float t);
    float u(float t);
    int32_t broj_uzoraka() { return n_; }
    int32_t h_uzorak(int32_t mesto) { return mesto >= 0 && mesto < n_ ? x_[mesto] : 0; }
    int32_t u_uzorak(int32_t mesto) { return mesto >= 0 && mesto < n_ ? y_[mesto] : 0; }
};
using pslika = tslika*;

class tosciloskop : public tplatno {
    tslika slika_;
    bool otvoren_ = false;
    int po_slici_ = najvisxe_uzoraka;
    int u_sekundi_ = 400000;
    int zadnji_bafer_ = 0;
    uint32_t period_mks_ = 0, poslednja_mks_ = 0;
public:
    void napravi(int32_t sxirina, int32_t visina);
    bool otvoren() { return otvoren_; }
    void zatvori();
    void prikazxi();
    void postavi_ogranicxenxe_slika(int32_t u_sekundi) { period_mks_ = u_sekundi > 0 ? 1000000u / u_sekundi : 0; }
    void postavi_uzorkovanxe(int32_t po_slici, int32_t u_sekundi);
    float osvezxavanxe();
    bool uzmi_dogadxaj(tdogadxaj& dogadxaj);
    pslika slika() { return &slika_; }
};

class tpreobraziv : public tcrtlxivo {
    tvektor2 polozaj_ = {0, 0}, razmera_ = {1, 1}, oslonac_ = {0, 0};
    float ugao_ = 0, sjaj_ = 1;
protected:
    // Поставља матрицу и сјај предмета на платно, а у деструктору враћа старо.
    struct okruzenje {
        tplatno& p;
        float stari_sjaj;
        okruzenje(tplatno& platno, tpreobraziv& predmet);
        ~okruzenje();
    };
    tokvir okvir_temena(const tvektor2* t, int n);  // оквир већ пресликаних темена
public:
    void postavi_polozxaj(float h, float u) { polozaj_ = {h, u}; }
    void pomeri(float dh, float du) { polozaj_ = polozaj_ + tvektor2{dh, du}; }
    tvektor2 polozxaj() { return polozaj_; }
    void postavi_rotaciju(float stepeni);
    void okreni(float stepeni) { postavi_rotaciju(ugao_ + stepeni); }
    float rotacija() { return ugao_; }
    void postavi_razmeru(float rh, float ru) { razmera_ = {rh, ru}; }
    void postavi_oslonac(float h, float u) { oslonac_ = {h, u}; }
    void postavi_sjaj(float sjaj) { sjaj_ = sjaj; }
    tmatrica matrica();
};

class toblik : public tpreobraziv {
public:
    virtual int32_t broj_tacxaka() = 0;
    virtual tvektor2 teme(int32_t mesto) = 0;
    tokvir granice();
    void iscrtaj(tplatno& platno) override;
};

class tkrug : public toblik {
    float r_ = 1;
    int n_ = 32;
public:
    void napravi(float poluprecxnik) { r_ = poluprecxnik; }
    void postavi_poluprecxnik(float poluprecxnik) { r_ = poluprecxnik; }
    float poluprecxnik() { return r_; }
    void postavi_broj_tacxaka(int32_t broj) { n_ = broj < 3 ? 3 : broj > 128 ? 128 : broj; }
    int32_t broj_tacxaka() override { return n_; }
    tvektor2 teme(int32_t mesto) override;
};

class tpravougaonik : public toblik {
    tvektor2 velicina_ = {1, 1};
public:
    void napravi(float sxirina, float visina) { velicina_ = {sxirina, visina}; }
    void postavi_velicxinu(float sxirina, float visina) { velicina_ = {sxirina, visina}; }
    tvektor2 velicxina() { return velicina_; }
    int32_t broj_tacxaka() override { return 4; }
    tvektor2 teme(int32_t mesto) override;
};

class tmnogougao : public toblik {
    tvektor2 t_[najvisxe_temena_mnogougla] = {};
    int n_ = 3;
public:
    void napravi(int32_t broj) { n_ = broj < 2 ? 2 : broj > najvisxe_temena_mnogougla ? static_cast<int>(najvisxe_temena_mnogougla) : static_cast<int>(broj); }
    void postavi_teme(int32_t mesto, float h, float u) { if (mesto >= 0 && mesto < n_) t_[mesto] = {h, u}; }
    int32_t broj_tacxaka() override { return n_; }
    tvektor2 teme(int32_t mesto) override { return mesto >= 0 && mesto < n_ ? t_[mesto] : tvektor2{0, 0}; }
};

class tniztemena : public tpreobraziv {
    tvektor2 t_[najvisxe_temena_niza];
    int n_ = 0;
    tvrstacrtanxa vrsta_ = vcizlomlxena;
public:
    void napravi(tvrstacrtanxa vrsta) { vrsta_ = vrsta; n_ = 0; }
    void dodaj(float h, float u) { if (n_ < najvisxe_temena_niza) t_[n_++] = {h, u}; }
    void isprazni() { n_ = 0; }
    int32_t broj_temena() { return n_; }
    void iscrtaj(tplatno& platno) override;
};

class tkriva : public tpreobraziv {
    tfunkcija fh_ = nullptr, fu_ = nullptr;
    float od_ = 0, do_ = 1;
    int n_ = 0;
public:
    void napravi(tfunkcija fh, tfunkcija fu, float od_t, float do_t, int32_t tacxaka);
    void iscrtaj(tplatno& platno) override;
};

class tslicxica : public tpreobraziv {
    const tpotez* p_ = nullptr;
    int n_ = 0;
public:
    void napravi(otvoren_niz<const tpotez> potezi) { postavi_poteze(potezi); }
    void postavi_poteze(otvoren_niz<const tpotez> potezi) { p_ = potezi.e; n_ = potezi.duzxina; }
    tokvir granice();
    void iscrtaj(tplatno& platno) override;
};

class ttekst : public tpreobraziv {
    tniska<128> s_;
    float slovo_ = 24;
public:
    void napravi(const niska& s, float visina_slova) { s_ = s; slovo_ = visina_slova; }
    void postavi_nisku(const niska& s) { s_ = s; }
    void postavi_visinu(float visina_slova) { slovo_ = visina_slova; }
    float sxirina();
    tokvir granice();
    void iscrtaj(tplatno& platno) override;
};

class tsat {
    uint32_t pocetak_ = mikrosekunde();
public:
    float proteklo() { return static_cast<float>(mikrosekunde() - pocetak_) * 1e-6f; }
    float ponovo();
};

class tdyojstik {
    tpin ph_ = pa0, pu_ = pa1;
    float ch_ = 2048, cu_ = 2048, mrtva_ = 8;
    float osa(tpin pin, float sredina);
public:
    void napravi(tpin pin_h, tpin pin_u);
    float h() { return osa(ph_, ch_); }
    float u() { return osa(pu_, cu_); }
    void postavi_mrtvu_zonu(float koliko) { mrtva_ = ogranicxi(koliko, 0.0f, 99.0f); }
};

#ifdef HAL_TIM_MODULE_ENABLED
class tzvucxnik {
    tsxim izlaz_;
    bool svira_ = false;
    uint32_t pocetak_ = 0, trajanje_ = 0;
    tzvucxnik* sledeci_ = nullptr;
    bool upisan_ = false;
    friend void osvezi_zvucnike();
public:
    void napravi(TIM_HandleTypeDef& tajmer, uint32_t kanal);
    void sviraj(float frekvencija, uint32_t trajanxe_ms);
    void cyuti();
    bool svira();
};
#endif

void povezxi_dugme(tdugme dugme, tpin pin, bool aktivno = false);
bool dugme_pritisnuto(tdugme dugme);

/// Потези једног знака (srb_slova.cpp): парови цифара „ху“, размак диже перо.
const char* potezi_znaka(char16_t znak, int& kvacica);

}  // namespace srb

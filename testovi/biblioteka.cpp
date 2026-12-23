// Провере C++ библиотеке на рачунару. Без аргумената ради провере; са аргументом
// „slika“ исписује узорке пробне слике.
#include <cmath>
#include <cstdio>
#include <cstring>
#include <string>

#include "racunar.hpp"

using namespace srb;

static int losih = 0;
#define TREBA(uslov) ((uslov) ? void() : (losih++, void(std::printf("НЕ ВАЖИ %s:%d: %s\n", __FILE__, __LINE__, #uslov))))
static bool blizu(float a, float b, float tol = 0.01f) { return std::fabs(a - b) <= tol; }

static void osnova() {
    TREBA(u_nisku(-2147483647 - 1) == niska(u"-2147483648"));
    TREBA(u_nisku(0) == niska(u"0"));
    TREBA(rniska(3.14159f, 2) == niska(u"3.14"));
    TREBA(rniska(-0.001f, 2) == niska(u"0.00"));
    TREBA(rniska(0.999f, 2) == niska(u"1.00"));
    TREBA(rniska(-2.5f, 0) == niska(u"-3"));
    TREBA(u_broj(u"-42") == -42 && u_broj(u"12а") == 0 && u_broj(u"") == 0 && u_broj(u"99999999999") == 0);
    TREBA(kopiraj(u"Здраво", 2, 3) == niska(u"дра"));
    TREBA(kopiraj(u"Здраво", 5, 99) == niska(u"во") && kopiraj(u"аб", 9, 1).duzxina == 0);
    TREBA(nadxi(u"рав", u"Здраво") == 3 && nadxi(u"ж", u"Здраво") == 0);
    TREBA(niska(u"а") + u"б" + u'в' == niska(u"абв"));
    TREBA(tniska<3>(u"абвг") == niska(u"абв"));
    TREBA(niska(u"аб") < niska(u"ав") && niska(u"а") < niska(u"аб"));
    TREBA(veliko(u'ђ') == u'Ђ' && veliko(u'џ') == u'Џ' && veliko(u'ш') == u'Ш' && veliko(u'š') == u'Š' && veliko(u'1') == u'1');
    TREBA(zaokruzxi(2.5f) == 3 && zaokruzxi(-2.5f) == -3 && pod(-0.1f) == -1 && odseci(-1.9f) == -1);
    TREBA(bit(8, 3) && !bit(8, 2) && sa_bitom(0, 31) == 0x80000000u && bez_bita(0xFF, 0) == 0xFE);
    posej(1);
    int najmanji = 99, najveci = -1;
    for (int i = 0; i < 2000; i++) {
        const int v = slucxajan(6);
        if (v < najmanji) najmanji = v;
        if (v > najveci) najveci = v;
        const float r = rslucxajan();
        TREBA(r >= 0 && r < 1);
    }
    TREBA(najmanji == 0 && najveci == 5);

    niz<int, -2, 2> a = {{1, 2, 3, 4, 5}};
    TREBA(a[-2] == 1 && a[2] == 5 && otvoren_niz<const int>(a)[4] == 5);
    skup<10, 90> s;
    s.ukljuci(10).ukljuci_opseg(40, 45).iskljuci(42);
    TREBA(s.sadrzi(10) && s.sadrzi(45) && !s.sadrzi(42) && !s.sadrzi(9) && !s.sadrzi(200));

    static std::string izlaz_t;
    izlaz_teksta = [](const uint8_t* b, int n) { izlaz_t.append(reinterpret_cast<const char*>(b), n); };
    pisxired(u"Ђ=", 5, u' ', 1.5f, u' ', true, static_cast<uint8_t>(7), -1099511627776LL);
    TREBA(izlaz_t == "Ђ=5 1.500 тачно7-1099511627776\r\n");
}

static void geometrija() {
    TREBA(blizu(duzxina_vektora(vektor(3, 4)), 5) && blizu(pravac(90).u, 1) && blizu(pravac(90).h, 0));
    TREBA(seku_se(okvir(0, 0, 10, 10), okvir(9, 9, 5, 5)) && !seku_se(okvir(0, 0, 10, 10), okvir(10, 0, 5, 5)));
    TREBA(sadrzxi(okvir(0, 0, 10, 10), vektor(5, 5)) && !sadrzxi(okvir(0, 0, 10, 10), vektor(10, 5)));

    tpravougaonik p;
    p.napravi(40, 20);
    p.postavi_oslonac(20, 10);
    p.postavi_polozxaj(100, 100);
    p.postavi_rotaciju(90);
    tokvir o = p.granice();
    TREBA(blizu(o.levo, 90) && blizu(o.gore, 80) && blizu(o.sxirina, 20) && blizu(o.visina, 40));
    p.postavi_rotaciju(-90);
    TREBA(blizu(p.rotacija(), 270));
    p.postavi_razmeru(2, 1);
    p.postavi_rotaciju(0);
    TREBA(blizu(p.granice().sxirina, 80));

    const tmatrica a = {1, 2, 3, 4, 5, 6}, b = {2, 0, 1, 3, -1, 4};
    const tvektor2 t = {0.5f, -2}, v1 = preslika(pomnozxi(a, b), t), v2 = preslika(a, preslika(b, t));
    TREBA(blizu(v1.h, v2.h) && blizu(v1.u, v2.u));

    tpogled pg;
    pg.napravi(400, 300, 800, 600);
    TREBA(blizu(preslika(pg.matrica(), {800, 600}).h, 1) && blizu(preslika(pg.matrica(), {0, 300}).h, -1) && blizu(preslika(pg.matrica(), {0, 300}).u, 0));
}

// Да ли функције пролазе кроз тачку (h, u) платна 800 x 600, на мање од 3 јединице?
static bool prolazi(float h, float u, float tol = 3) {
    for (size_t i = 0; i < izlaz.x.size(); i++) {
        const float x = (izlaz.x[i] - 256.0f) / 3584.0f * 800.0f, y = 300 - (izlaz.y[i] - 2048.0f) / 3584.0f * 800.0f;
        if (std::hypot(x - h, y - u) < tol) return true;
    }
    return false;
}

static void crtanje() {
    static tosciloskop o;
    o.napravi(800, 600);
    TREBA(o.otvoren() && izlaz.ukljucen && izlaz.u_sekundi == 400000);

    // Празна слика не оставља зрак на једном месту.
    o.prikazxi();
    TREBA(izlaz.x.size() == 4096 && blizu(o.osvezxavanxe(), 97.66f));
    uint16_t najm = 4095, najv = 0;
    for (uint16_t v : izlaz.x) { if (v < najm) najm = v; if (v > najv) najv = v; }
    TREBA(najm == 256 && najv == 3840);

    // Прави се тачно 4096 узорака, у опсегу у ком је DAC праволинијски.
    tkrug k;
    k.napravi(100);
    k.postavi_polozxaj(400, 300);
    tpravougaonik p;
    p.napravi(50, 50);
    o.obrisxi();
    o.nacrtaj(k);
    o.nacrtaj(p);
    o.prikazxi();
    TREBA(izlaz.x.size() == 4096);
    TREBA(prolazi(500, 300) && prolazi(400, 200) && prolazi(400, 400) && prolazi(0, 0) && prolazi(50, 50) && prolazi(25, 0) && !prolazi(400, 300, 50));
    for (size_t i = 0; i < izlaz.x.size(); i++) TREBA(izlaz.x[i] >= 256 && izlaz.x[i] <= 3840 && izlaz.y[i] >= 256 && izlaz.y[i] <= 3840);

    // Функције х(т) и у(т) дају исте вредности као узорци, у волтима.
    tslika& s = *o.slika();
    TREBA(s.broj_uzoraka() == 4096);
    TREBA(blizu(s.h(0), izlaz.x[0] * 3.3f / 4095) && blizu(s.u(0.5f), izlaz.y[2048] * 3.3f / 4095) && blizu(s.h(1.0f), s.h(0)));
    TREBA(s.h_uzorak(100) == izlaz.x[100] && s.h_uzorak(-1) == 0 && s.h_uzorak(4096) == 0);

    // Једнак сјај: дужа линија добија сразмерно више узорака, а сјај 2 двоструко више.
    auto uzoraka_ispod = [](float u) { int n = 0; for (uint16_t y : izlaz.y) n += 300 - (y - 2048.0f) / 3584.0f * 800.0f > u; return n; };
    o.obrisxi();
    o.linija(100, 100, 200, 100);
    o.linija(100, 500, 400, 500);
    o.prikazxi();
    TREBA(blizu(static_cast<float>(uzoraka_ispod(300)) / 4096, 0.75f));
    o.obrisxi();
    o.linija(100, 100, 400, 100);
    o.postavi_sjaj(2);
    o.linija(100, 500, 400, 500);
    o.prikazxi();
    TREBA(blizu(static_cast<float>(uzoraka_ispod(300)) / 4096, 0.667f));

    // Одсецање: оно што је ван екрана нестаје, а дуж преко ивице се скраћује.
    o.obrisxi();
    o.linija(-500, 300, 1500, 300);
    o.linija(-100, -100, -200, 900);
    o.linija(NAN, 0, 10, 10);
    o.prikazxi();
    TREBA(prolazi(0, 300) && prolazi(800, 300) && !prolazi(0, 0, 200));

    // Матрице се слажу и враћају; превише нивоа не квари упареност.
    o.obrisxi();
    for (int i = 0; i < 20; i++) o.gurni_matricu(jedinicxna());
    for (int i = 0; i < 20; i++) o.vrati_matricu();
    o.gurni_matricu({1, 0, 0, 1, 100, 0});
    o.gurni_matricu({2, 0, 0, 2, 0, 0});
    o.linija(50, 50, 60, 50);
    o.vrati_matricu();
    o.vrati_matricu();
    o.linija(700, 500, 710, 500);
    o.prikazxi();
    TREBA(prolazi(200, 100) && prolazi(220, 100) && prolazi(700, 500) && !prolazi(50, 50));

    // Камера.
    tpogled pg;
    pg.napravi(1000, 1000, 80, 60);
    o.obrisxi();
    o.postavi_pogled(pg);
    o.linija(1000, 1000, 1010, 1000);
    o.prikazxi();
    TREBA(prolazi(400, 300) && prolazi(500, 300));
    o.postavi_ceo_pogled();

    // Претерано сложена слика се скраћује, а не прелије бафер.
    o.obrisxi();
    for (int i = 0; i < 5000; i++) o.linija(slucxajan(800), slucxajan(600), slucxajan(800), slucxajan(600));
    o.prikazxi();
    TREBA(izlaz.x.size() == 4096);
    o.postavi_uzorkovanxe(256, 100000);
    o.obrisxi();
    for (int i = 0; i < 300; i++) o.tacxka(i, i);
    o.prikazxi();
    TREBA(izlaz.x.size() == 900);  // 300 тачака, свака са скоком од 2 узорка
    o.obrisxi();
    o.tacxka(5, 5);
    o.prikazxi();
    TREBA(izlaz.x.size() == 256);
    o.postavi_uzorkovanxe(4096, 400000);

    // Сличица, низ темена, текст.
    static const tpotez crtez[] = {{100, 100, false}, {200, 100, true}, {300, 300, false}, {300, 400, true}};
    tslicxica sl;
    sl.napravi({crtez, 4});
    o.obrisxi();
    o.nacrtaj(sl);
    tniztemena nt;
    nt.napravi(vcduzxi);
    nt.dodaj(600, 100); nt.dodaj(700, 100); nt.dodaj(600, 200); nt.dodaj(700, 200);
    o.nacrtaj(nt);
    o.prikazxi();
    TREBA(prolazi(150, 100) && prolazi(300, 350) && !prolazi(250, 200) && prolazi(650, 200) && !prolazi(650, 150, 20));
    ttekst t;
    t.napravi(u"НН\nН", 60);
    TREBA(blizu(t.sxirina(), 100) && blizu(t.granice().visina, 160));

    // Ограничење броја слика чека, али не надокнађује велико кашњење.
    o.postavi_ogranicxenxe_slika(50);
    o.prikazxi();
    const uint64_t pre = lazno_vreme_mks;
    for (int i = 0; i < 50; i++) o.prikazxi();
    TREBA(lazno_vreme_mks - pre > 980000 && lazno_vreme_mks - pre < 1020000);

    o.zatvori();
    TREBA(!o.otvoren() && !izlaz.ukljucen);
}

static void ulazi() {
    tosciloskop o;
    tdogadxaj d;
    povezxi_dugme(dlevo, d2);
    sacxekaj(100);
    TREBA(!o.uzmi_dogadxaj(d) && d.vrsta == dgnema && !dugme_pritisnuto(dlevo));
    lazne_nozice[d2] = false;  // дугме спаја ножицу са масом
    TREBA(o.uzmi_dogadxaj(d) && d.vrsta == dgpritisnuto && d.dugme == dlevo && !o.uzmi_dogadxaj(d));
    lazne_nozice[d2] = true;   // треперење у првих 10 ms се не рачуна
    TREBA(dugme_pritisnuto(dlevo) && !o.uzmi_dogadxaj(d));
    sacxekaj(20);
    TREBA(o.uzmi_dogadxaj(d) && d.vrsta == dgotpusxteno && !dugme_pritisnuto(dlevo));
    lazne_nozice[plavo_dugme] = true;
    TREBA(dugme_pritisnuto(dplavo));

    lazni_adc[a0] = 2100;
    lazni_adc[a1] = 2000;
    tdyojstik j;
    j.napravi(a0, a1);
    TREBA(j.h() == 0 && j.u() == 0);
    lazni_adc[a0] = 4095;
    lazni_adc[a1] = 0;
    TREBA(blizu(j.h(), 100) && blizu(j.u(), -100));

    tsat s;
    s.ponovo();
    sacxekaj(1500);
    TREBA(blizu(s.proteklo(), 1.5f) && blizu(s.ponovo(), 1.5f) && s.proteklo() < 0.01f);
}

int main() {
    osnova();
    geometrija();
    crtanje();
    ulazi();
    std::printf(losih ? "%d провера није прошло\n" : "Све провере су прошле\n", losih);
    return losih != 0;
}

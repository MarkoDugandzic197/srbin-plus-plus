// Замена за плочу кад се библиотека проверава на рачунару: време тече само кад се
// чека, дугмад и ножице су променљиве, а функције х(т) и у(т) се само запамте.
#include "racunar.hpp"

#include "../biblioteka/srb_izlaz.hpp"

namespace srb {
uint64_t lazno_vreme_mks = 0;
bool lazne_nozice[128] = {};
int32_t lazni_adc[128] = {};
lazni_izlaz izlaz;

void rezxim_pina(tpin pin, trezximpina r) { lazne_nozice[pin] = r == rpulazgore; }
void postavi_pin(tpin pin, bool s) { lazne_nozice[pin] = s; }
void obrni_pin(tpin pin) { lazne_nozice[pin] = !lazne_nozice[pin]; }
bool stanxe_pina(tpin pin) { return lazne_nozice[pin]; }
int32_t cxitaj_analogno(tpin pin) { return lazni_adc[pin]; }
uint32_t milisekunde() { return static_cast<uint32_t>(lazno_vreme_mks / 1000); }
uint32_t mikrosekunde() { return static_cast<uint32_t>(lazno_vreme_mks++); }
void sacxekaj(uint32_t ms) { lazno_vreme_mks += ms * 1000ull; }
void sacxekaj_mks(uint32_t mks) { lazno_vreme_mks += mks; }

void izlaz_pokreni(uint32_t u_sekundi) { izlaz.ukljucen = true; izlaz.u_sekundi = u_sekundi; }
void izlaz_zaustavi() { izlaz.ukljucen = false; }
void izlaz_prikazi(const uint16_t* x, const uint16_t* y, int n) {
    izlaz.x.assign(x, x + n);
    izlaz.y.assign(y, y + n);
    izlaz.slika++;
}
void izlaz_sacekaj_zamenu() {}
}  // namespace srb

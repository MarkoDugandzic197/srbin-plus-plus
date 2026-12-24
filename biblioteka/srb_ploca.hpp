// Србин++: плоча NUCLEO-H533RE. Одговара модулу moduli/плоча.txt.
#pragma once
#include "srb_osnova.hpp"

#ifndef SRB_RACUNAR  // на рачунару (провере) нема HAL-а
#ifndef STM32H533xx
#error "Модули плоча и осцилоскоп раде само на плочи NUCLEO-H533RE."
#endif
#include "stm32h5xx_hal.h"
#endif

namespace srb {

using tpin = uint8_t;  // горња 4 бита: порт (A = 0), доња 4 бита: ножица
enum trezximpina { rpulaz, rpulazgore, rpulazdole, rpizlaz, rpizlazotvoren, rpanalogni };

constexpr tpin pa0 = 0x00, pa1 = 0x01, pa2 = 0x02, pa3 = 0x03, pa4 = 0x04, pa5 = 0x05, pa6 = 0x06, pa7 = 0x07,
    pa8 = 0x08, pa9 = 0x09, pa10 = 0x0A, pa11 = 0x0B, pa12 = 0x0C, pa13 = 0x0D, pa14 = 0x0E, pa15 = 0x0F,
    pb0 = 0x10, pb1 = 0x11, pb2 = 0x12, pb3 = 0x13, pb4 = 0x14, pb5 = 0x15, pb6 = 0x16, pb7 = 0x17,
    pb8 = 0x18, pb10 = 0x1A, pb12 = 0x1C, pb13 = 0x1D, pb14 = 0x1E, pb15 = 0x1F,
    pc0 = 0x20, pc1 = 0x21, pc2 = 0x22, pc3 = 0x23, pc4 = 0x24, pc5 = 0x25, pc6 = 0x26, pc7 = 0x27,
    pc8 = 0x28, pc9 = 0x29, pc10 = 0x2A, pc11 = 0x2B, pc12 = 0x2C, pc13 = 0x2D, pc14 = 0x2E, pc15 = 0x2F,
    pd2 = 0x32, ph0 = 0x70, ph1 = 0x71;
constexpr tpin d0 = pb15, d1 = pb14, d2 = pc8, d3 = pb3, d4 = pb5, d5 = pb4, d6 = pb10, d7 = pa8, d8 = pc7, d9 = pc6,
    d10 = pc9, d11 = pa7, d12 = pa6, d13 = pa5, d14 = pb7, d15 = pb6;
constexpr tpin a0 = pa0, a1 = pa1, a2 = pb1, a3 = pb0, a4 = pc1, a5 = pc0;
constexpr tpin plavo_dugme = pc13, lampica = pa5;

void rezxim_pina(tpin pin, trezximpina rezxim);
void postavi_pin(tpin pin, bool stanje);
void obrni_pin(tpin pin);
bool stanxe_pina(tpin pin);
int32_t cxitaj_analogno(tpin pin);

uint32_t milisekunde();
uint32_t mikrosekunde();
void sacxekaj(uint32_t ms);
void sacxekaj_mks(uint32_t mks);

void zabrani_prekide();
void dozvoli_prekide();
void cxekaj_prekid();
void resetuj();

// Класе за UART, I2C, SPI и ШИМ постоје само ако је та периферија укључена у CubeMX-у.
#ifdef HAL_UART_MODULE_ENABLED
class tserijska {
    UART_HandleTypeDef* h_ = nullptr;
public:
    void napravi(UART_HandleTypeDef& rucxka) { h_ = &rucxka; }
    void pisxi_tekst(const niska& s);
    void pisxi_bajt(uint8_t b);
    bool ima_bajt();
    uint8_t cxitaj_bajt();
};
void postavi_ispis(UART_HandleTypeDef& rucxka);
#endif

#ifdef HAL_I2C_MODULE_ENABLED
class ti2c {
    I2C_HandleTypeDef* h_ = nullptr;
public:
    void napravi(I2C_HandleTypeDef& rucxka) { h_ = &rucxka; }
    bool postoji(uint8_t adresa);
    bool posxalxi(uint8_t adresa, otvoren_niz<const uint8_t> podaci);
    bool primi(uint8_t adresa, otvoren_niz<uint8_t> podaci);
    bool upisxi_registar(uint8_t adresa, uint8_t registar, uint8_t vrednost);
    int32_t cxitaj_registar(uint8_t adresa, uint8_t registar);
};
#endif

#ifdef HAL_SPI_MODULE_ENABLED
class tspi {
    SPI_HandleTypeDef* h_ = nullptr;
    tpin izbor_ = 0;
public:
    void napravi(SPI_HandleTypeDef& rucxka, tpin izbor);
    bool posxalxi(otvoren_niz<const uint8_t> podaci);
    bool razmeni(otvoren_niz<uint8_t> podaci);
};
#endif

#ifdef HAL_TIM_MODULE_ENABLED
class tsxim {
    TIM_HandleTypeDef* h_ = nullptr;
    uint32_t kanal_ = 0;
    float ispuna_ = 0.5f;
public:
    void napravi(TIM_HandleTypeDef& tajmer, uint32_t kanal) { h_ = &tajmer; kanal_ = kanal; }
    void postavi_frekvenciju(float hc);
    void postavi_ispunu(float deo);
    void kreni();
    void stani();
};
#endif

}  // namespace srb

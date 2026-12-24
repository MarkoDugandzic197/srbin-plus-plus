#include "srb_ploca.hpp"

#ifndef SRB_RACUNAR

namespace srb {

static GPIO_TypeDef* port_od(tpin pin) {
    switch (pin >> 4) {
        case 0: return GPIOA;
        case 1: return GPIOB;
        case 2: return GPIOC;
        case 3: return GPIOD;
        default: return GPIOH;
    }
}
static uint32_t maska_od(tpin pin) { return 1u << (pin & 15); }

void rezxim_pina(tpin pin, trezximpina rezxim) {
    switch (pin >> 4) {
        case 0: __HAL_RCC_GPIOA_CLK_ENABLE(); break;
        case 1: __HAL_RCC_GPIOB_CLK_ENABLE(); break;
        case 2: __HAL_RCC_GPIOC_CLK_ENABLE(); break;
        case 3: __HAL_RCC_GPIOD_CLK_ENABLE(); break;
        default: __HAL_RCC_GPIOH_CLK_ENABLE(); break;
    }
    GPIO_InitTypeDef g = {};
    g.Pin = maska_od(pin);
    g.Speed = GPIO_SPEED_FREQ_LOW;
    g.Pull = rezxim == rpulazgore ? GPIO_PULLUP : rezxim == rpulazdole ? GPIO_PULLDOWN : GPIO_NOPULL;
    g.Mode = rezxim == rpizlaz ? GPIO_MODE_OUTPUT_PP
             : rezxim == rpizlazotvoren ? GPIO_MODE_OUTPUT_OD
             : rezxim == rpanalogni ? GPIO_MODE_ANALOG
                                    : GPIO_MODE_INPUT;
    HAL_GPIO_Init(port_od(pin), &g);
}
void postavi_pin(tpin pin, bool stanje) { port_od(pin)->BSRR = stanje ? maska_od(pin) : maska_od(pin) << 16; }
void obrni_pin(tpin pin) { postavi_pin(pin, !(port_od(pin)->ODR & maska_od(pin))); }
bool stanxe_pina(tpin pin) { return port_od(pin)->IDR & maska_od(pin); }

// ---- аналогни улази: ADC1, директно преко регистара (не дирај га у CubeMX-у) ----

static int adc_kanal(tpin pin) {
    switch (pin) {
        case pa0: return 0;
        case pa1: return 1;
        case pa2: return 14;
        case pa3: return 15;
        case pa4: return 18;
        case pa5: return 19;
        case pa6: return 3;
        case pa7: return 7;
        case pb0: return 9;
        case pb1: return 5;
        case pc0: return 10;
        case pc1: return 11;
        case pc2: return 12;
        case pc3: return 13;
        case pc4: return 4;
        case pc5: return 8;
        default: return -1;
    }
}
// Командни битови ADC_CR се не смеју случајно поново уписати као 1.
static void adc_komanda(uint32_t bit) {
    constexpr uint32_t KOMANDE = ADC_CR_ADCAL | ADC_CR_JADSTP | ADC_CR_ADSTP | ADC_CR_JADSTART | ADC_CR_ADSTART | ADC_CR_ADDIS | ADC_CR_ADEN;
    ADC1->CR = (ADC1->CR & ~KOMANDE) | bit;
}
static void adc_ukljuci() {
    if (ADC1->CR & ADC_CR_ADEN) return;
    __HAL_RCC_ADC_CLK_ENABLE();
    ADC12_COMMON->CCR = (ADC12_COMMON->CCR & ~(ADC_CCR_CKMODE | ADC_CCR_PRESC)) | ADC_CCR_CKMODE;  // HCLK / 4, највише 62.5 MHz
    ADC1->CR &= ~ADC_CR_DEEPPWD;
    ADC1->CR |= ADC_CR_ADVREGEN;
    sacxekaj_mks(40);
    ADC1->CR &= ~ADC_CR_ADCALDIF;
    adc_komanda(ADC_CR_ADCAL);
    while (ADC1->CR & ADC_CR_ADCAL) {}
    sacxekaj_mks(2);
    ADC1->ISR = ADC_ISR_ADRDY;
    adc_komanda(ADC_CR_ADEN);
    while (!(ADC1->ISR & ADC_ISR_ADRDY)) {}
    ADC1->CFGR = ADC_CFGR_OVRMOD | ADC_CFGR_JQDIS;  // 12 бита, један узорак на захтев
    ADC1->OR |= ADC_OR_OP0;            // канал 0 је иначе одвојен од ножице PA0
}
int32_t cxitaj_analogno(tpin pin) {
    const int kanal = adc_kanal(pin);
    if (kanal < 0) return -1;
    adc_ukljuci();
    const uint32_t analogni = 3u << ((pin & 15) * 2);
    if ((port_od(pin)->MODER & analogni) != analogni) rezxim_pina(pin, rpanalogni);
    volatile uint32_t& smpr = kanal < 10 ? ADC1->SMPR1 : ADC1->SMPR2;
    const int pomak = (kanal % 10) * 3;
    smpr = (smpr & ~(7u << pomak)) | (4u << pomak);  // 47.5 тактова узорковања
    ADC1->SQR1 = static_cast<uint32_t>(kanal) << ADC_SQR1_SQ1_Pos;
    ADC1->ISR = ADC_ISR_EOC;
    adc_komanda(ADC_CR_ADSTART);
    while (!(ADC1->ISR & ADC_ISR_EOC)) {}
    return static_cast<int32_t>(ADC1->DR & 0xFFF);
}

// ---- време: SysTick, као и HAL ----

uint32_t milisekunde() { return HAL_GetTick(); }
uint32_t mikrosekunde() {
    uint32_t ms, v;
    do { ms = HAL_GetTick(); v = SysTick->VAL; } while (ms != HAL_GetTick());
    const uint32_t period = SysTick->LOAD + 1;
    return ms * 1000u + static_cast<uint32_t>(static_cast<uint64_t>(period - 1 - v) * 1000u / period);
}
void sacxekaj(uint32_t ms) { HAL_Delay(ms); }
void sacxekaj_mks(uint32_t mks) {
    const uint32_t pocetak = mikrosekunde();
    while (mikrosekunde() - pocetak < mks) {}
}

void zabrani_prekide() { __disable_irq(); }
void dozvoli_prekide() { __enable_irq(); }
void cxekaj_prekid() { __WFI(); }
void resetuj() { NVIC_SystemReset(); }

constexpr uint32_t ROK_MS = 100;  // колико се чека уређај који не одговара

#ifdef HAL_UART_MODULE_ENABLED
void tserijska::pisxi_tekst(const niska& s) {
    for (int i = 0; i < s.duzxina; i++) {
        const char16_t z = s.znaci[i];
        if (z < 0x80) pisxi_bajt(static_cast<uint8_t>(z));
        else if (z < 0x800) { pisxi_bajt(0xC0 | (z >> 6)); pisxi_bajt(0x80 | (z & 0x3F)); }
        else { pisxi_bajt(0xE0 | (z >> 12)); pisxi_bajt(0x80 | ((z >> 6) & 0x3F)); pisxi_bajt(0x80 | (z & 0x3F)); }
    }
}
void tserijska::pisxi_bajt(uint8_t b) { HAL_UART_Transmit(h_, &b, 1, ROK_MS); }
bool tserijska::ima_bajt() { return __HAL_UART_GET_FLAG(h_, UART_FLAG_RXNE); }
uint8_t tserijska::cxitaj_bajt() {
    uint8_t b = 0;
    HAL_UART_Receive(h_, &b, 1, HAL_MAX_DELAY);
    return b;
}
static UART_HandleTypeDef* ispis = nullptr;
void postavi_ispis(UART_HandleTypeDef& rucxka) {
    ispis = &rucxka;
    izlaz_teksta = [](const uint8_t* b, int n) { HAL_UART_Transmit(ispis, b, static_cast<uint16_t>(n), ROK_MS); };
}
#endif

#ifdef HAL_I2C_MODULE_ENABLED
bool ti2c::postoji(uint8_t adresa) { return HAL_I2C_IsDeviceReady(h_, adresa << 1, 2, ROK_MS) == HAL_OK; }
bool ti2c::posxalxi(uint8_t adresa, otvoren_niz<const uint8_t> p) {
    return HAL_I2C_Master_Transmit(h_, adresa << 1, const_cast<uint8_t*>(p.e), p.duzxina, ROK_MS) == HAL_OK;
}
bool ti2c::primi(uint8_t adresa, otvoren_niz<uint8_t> p) {
    return HAL_I2C_Master_Receive(h_, adresa << 1, p.e, p.duzxina, ROK_MS) == HAL_OK;
}
bool ti2c::upisxi_registar(uint8_t adresa, uint8_t registar, uint8_t vrednost) {
    return HAL_I2C_Mem_Write(h_, adresa << 1, registar, I2C_MEMADD_SIZE_8BIT, &vrednost, 1, ROK_MS) == HAL_OK;
}
int32_t ti2c::cxitaj_registar(uint8_t adresa, uint8_t registar) {
    uint8_t v = 0;
    return HAL_I2C_Mem_Read(h_, adresa << 1, registar, I2C_MEMADD_SIZE_8BIT, &v, 1, ROK_MS) == HAL_OK ? v : -1;
}
#endif

#ifdef HAL_SPI_MODULE_ENABLED
void tspi::napravi(SPI_HandleTypeDef& rucxka, tpin izbor) {
    h_ = &rucxka;
    izbor_ = izbor;
    rezxim_pina(izbor, rpizlaz);
    postavi_pin(izbor, true);
}
bool tspi::posxalxi(otvoren_niz<const uint8_t> p) {
    postavi_pin(izbor_, false);
    const bool u_redu = HAL_SPI_Transmit(h_, p.e, p.duzxina, ROK_MS) == HAL_OK;
    postavi_pin(izbor_, true);
    return u_redu;
}
bool tspi::razmeni(otvoren_niz<uint8_t> p) {
    postavi_pin(izbor_, false);
    const bool u_redu = HAL_SPI_TransmitReceive(h_, p.e, p.e, p.duzxina, ROK_MS) == HAL_OK;
    postavi_pin(izbor_, true);
    return u_redu;
}
#endif

#ifdef HAL_TIM_MODULE_ENABLED
// Такт тајмера је такт његове магистрале, или двоструки ако је магистрала успорена.
static uint32_t takt_tajmera(const TIM_TypeDef* t) {
    const bool apb2 = t == TIM1 || t == TIM8 || t == TIM15;
    const uint32_t pclk = apb2 ? HAL_RCC_GetPCLK2Freq() : HAL_RCC_GetPCLK1Freq();
    return pclk == HAL_RCC_GetHCLKFreq() ? pclk : pclk * 2;
}
void tsxim::postavi_frekvenciju(float hc) {
    if (hc < 0.01f) hc = 0.01f;
    const float taktova = static_cast<float>(takt_tajmera(h_->Instance)) / hc;
    const uint32_t delilac = static_cast<uint32_t>(taktova / 65536.0f);
    const uint32_t psc = delilac > 65535 ? 65535 : delilac;
    uint32_t arr = static_cast<uint32_t>(taktova / static_cast<float>(psc + 1));
    arr = arr < 2 ? 1 : arr > 65536 ? 65535 : arr - 1;
    __HAL_TIM_SET_PRESCALER(h_, psc);
    __HAL_TIM_SET_AUTORELOAD(h_, arr);
    postavi_ispunu(ispuna_);
    h_->Instance->EGR = TIM_EGR_UG;
}
void tsxim::postavi_ispunu(float deo) {
    ispuna_ = ogranicxi(deo, 0.0f, 1.0f);
    const float period = static_cast<float>(__HAL_TIM_GET_AUTORELOAD(h_) + 1);
    __HAL_TIM_SET_COMPARE(h_, kanal_, static_cast<uint32_t>(ispuna_ * period + 0.5f));
}
void tsxim::kreni() { HAL_TIM_PWM_Start(h_, kanal_); }
void tsxim::stani() { HAL_TIM_PWM_Stop(h_, kanal_); }
#endif

}  // namespace srb

#endif  // SRB_RACUNAR

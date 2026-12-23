// Излаз две функције на STM32H533:
//
//   х[] --GPDMA1 канал 4--> DAC1 излаз 1 --> PA4 --> канал X осцилоскопа
//   у[] --GPDMA1 канал 5--> DAC1 излаз 2 --> PA5 --> канал Y осцилоскопа
//                 TIM6 даје такт за оба канала истовремено
//
// Све ради без процесора: DMA укруг преписује обе функције. Процесор само каже
// одакле да се чита следећи пролаз. TIM6, DAC1 и та два DMA канала не користи у CubeMX-у.
#include "srb_izlaz.hpp"

#ifndef SRB_RACUNAR
#include "stm32h5xx_hal.h"

namespace srb {

// Чвор који DMA сам учита на крају сваког проласка: дужина, адреса и опет овај чвор.
struct dma_cvor {
    uint32_t cbr1, csar, cllr;
};
alignas(32) static volatile dma_cvor cvorovi[2];
static DMA_Channel_TypeDef* const kanali[2] = {GPDMA1_Channel4, GPDMA1_Channel5};
static bool radi = false;
static uint32_t trazeno_x = 0, trazeno_y = 0, trazeno_bajtova = 0;

static uint32_t veza(const volatile dma_cvor* c) {
    return DMA_CLLR_UB1 | DMA_CLLR_USA | DMA_CLLR_ULL | (reinterpret_cast<uint32_t>(c) & DMA_CLLR_LA);
}
static uint32_t takt_tim6() {
    const uint32_t pclk = HAL_RCC_GetPCLK1Freq();
    return pclk == HAL_RCC_GetHCLKFreq() ? pclk : pclk * 2;
}

static void pokreni_kanal(int i, const uint16_t* podaci, uint32_t bajtova) {
    DMA_Channel_TypeDef* k = kanali[i];
    if (k->CCR & DMA_CCR_EN) {
        k->CCR |= DMA_CCR_SUSP;
        while (!(k->CSR & (DMA_CSR_SUSPF | DMA_CSR_IDLEF))) {}
    }
    k->CCR = DMA_CCR_RESET;
    while (k->CCR & DMA_CCR_EN) {}
    k->CFCR = DMA_CFCR_TCF | DMA_CFCR_HTF | DMA_CFCR_DTEF | DMA_CFCR_ULEF | DMA_CFCR_USEF | DMA_CFCR_SUSPF | DMA_CFCR_TOF;

    cvorovi[i].cbr1 = bajtova;
    cvorovi[i].csar = reinterpret_cast<uint32_t>(podaci);
    cvorovi[i].cllr = veza(&cvorovi[i]);

    k->CLBAR = reinterpret_cast<uint32_t>(&cvorovi[i]) & DMA_CLBAR_LBA;
    k->CTR1 = DMA_CTR1_SINC | DMA_CTR1_SDW_LOG2_0 | DMA_CTR1_DDW_LOG2_1;  // чита по 16 бита, пише по 32 (горњи део 0)
    k->CTR2 = DMA_CTR2_DREQ | ((i == 0 ? GPDMA1_REQUEST_DAC1_CH1 : GPDMA1_REQUEST_DAC1_CH2) << DMA_CTR2_REQSEL_Pos);
    k->CBR1 = bajtova;
    k->CSAR = reinterpret_cast<uint32_t>(podaci);
    k->CDAR = reinterpret_cast<uint32_t>(i == 0 ? &DAC1->DHR12R1 : &DAC1->DHR12R2);
    k->CLLR = veza(&cvorovi[i]);
    k->CCR = DMA_CCR_LAP | DMA_CCR_PRIO;  // чвор преко другог порта, највиши приоритет
    k->CCR |= DMA_CCR_EN;
}

static void pokreni_sve(const uint16_t* x, const uint16_t* y, uint32_t bajtova) {
    TIM6->CR1 &= ~TIM_CR1_CEN;
    DAC1->CR = 0;
    DAC1->SR = DAC_SR_DMAUDR1 | DAC_SR_DMAUDR2;
    pokreni_kanal(0, x, bajtova);
    pokreni_kanal(1, y, bajtova);

    const uint32_t hclk = HAL_RCC_GetHCLKFreq();
    const uint32_t hfsel = hclk > 160000000u ? DAC_MCR_HFSEL_1 : hclk > 80000000u ? DAC_MCR_HFSEL_0 : 0u;
    DAC1->MCR = hfsel;  // оба канала: излаз на ножицу кроз појачавач
    DAC1->DHR12RD = 2048u | (2048u << 16);
    const uint32_t okidac = DAC_CR_TSEL1_2 | DAC_CR_TSEL1_0 | DAC_CR_TEN1 | DAC_CR_DMAEN1;  // TIM6 TRGO
    DAC1->CR = okidac | (okidac << 16);
    DAC1->CR |= DAC_CR_EN1 | DAC_CR_EN2;
    TIM6->CNT = 0;
    TIM6->CR1 |= TIM_CR1_CEN;
}

void izlaz_pokreni(uint32_t uzoraka_u_sekundi) {
    __HAL_RCC_GPIOA_CLK_ENABLE();
    __HAL_RCC_DAC1_CLK_ENABLE();
    __HAL_RCC_TIM6_CLK_ENABLE();
    __HAL_RCC_GPDMA1_CLK_ENABLE();
    GPIO_InitTypeDef g = {};
    g.Pin = GPIO_PIN_4 | GPIO_PIN_5;
    g.Mode = GPIO_MODE_ANALOG;
    g.Pull = GPIO_NOPULL;
    HAL_GPIO_Init(GPIOA, &g);

    const uint32_t deli = takt_tim6() / (uzoraka_u_sekundi ? uzoraka_u_sekundi : 1);
    TIM6->PSC = 0;
    TIM6->ARR = deli < 2 ? 1 : deli > 65536 ? 65535 : deli - 1;
    TIM6->CR2 = TIM_CR2_MMS_1;  // сваки прелив је окидач (TRGO)
    TIM6->EGR = TIM_EGR_UG;
}

void izlaz_zaustavi() {
    TIM6->CR1 &= ~TIM_CR1_CEN;
    DAC1->CR = 0;
    for (auto* k : kanali) k->CCR = DMA_CCR_RESET;
    radi = false;
}

void izlaz_prikazi(const uint16_t* x, const uint16_t* y, int n) {
    trazeno_x = reinterpret_cast<uint32_t>(x);
    trazeno_y = reinterpret_cast<uint32_t>(y);
    trazeno_bajtova = static_cast<uint32_t>(n) * 2u;
    if (!radi) {
        pokreni_sve(x, y, trazeno_bajtova);
        radi = true;
        return;
    }
    // Оба чвора морају да се замене у истом проласку, иначе би се х једне слике
    // цртало са у друге. Зато се не мењају у последњих неколико узорака.
    constexpr uint32_t RAZMAK = 32;  // бајтова, то јест 16 узорака
    const uint32_t pocetak = HAL_GetTick();
    for (;;) {
        const uint32_t pre = __get_PRIMASK();
        __disable_irq();
        const uint32_t ostalo_x = kanali[0]->CBR1 & DMA_CBR1_BNDT, ostalo_y = kanali[1]->CBR1 & DMA_CBR1_BNDT;
        const bool sme = ostalo_x > RAZMAK && ostalo_y > RAZMAK;
        if (sme) {
            cvorovi[0].cbr1 = cvorovi[1].cbr1 = trazeno_bajtova;
            cvorovi[0].csar = trazeno_x;
            cvorovi[1].csar = trazeno_y;
            __DSB();
        }
        __set_PRIMASK(pre);
        if (sme) return;
        if (HAL_GetTick() - pocetak > 200) {  // DMA је стао: крени испочетка
            pokreni_sve(x, y, trazeno_bajtova);
            return;
        }
    }
}

void izlaz_sacekaj_zamenu() {
    if (!radi) return;
    const uint32_t pocetak = HAL_GetTick();
    while (HAL_GetTick() - pocetak < 200) {
        const uint32_t x = kanali[0]->CSAR, y = kanali[1]->CSAR;
        if (x >= trazeno_x && x <= trazeno_x + trazeno_bajtova && y >= trazeno_y && y <= trazeno_y + trazeno_bajtova) return;
    }
}

}  // namespace srb
#endif

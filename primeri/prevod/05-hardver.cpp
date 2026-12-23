// Овако преводилац треба да преведе primeri/05-хардвер.срб. Види 04-asteroidi.cpp.
#include "srb_ploca.hpp"
#include "main.h"

namespace program {

constexpr int32_t adresa_senzora = 0x68;
constexpr srb::niz<int32_t, 1, 3> granice = {{1000, 2000, 3000}};

enum tstanxe { cxeka, meri, sxalxe };
using tstanxa = srb::skup<cxeka, sxalxe>;
struct tmerenxe;
using pmerenxe = tmerenxe*;
struct __attribute__((packed)) tmerenxe {
    uint32_t vreme;
    uint16_t vrednost;
    pmerenxe sledecye;
};

static volatile uint32_t otkucaji = 0;
static uint32_t& broj_cxipa = *reinterpret_cast<uint32_t*>(0x08FFF800u);
[[maybe_unused]] alignas(32) static srb::niz<uint8_t, 0, 63> prijem{};
static srb::tserijska port{};
static srb::ti2c senzor{};
static tstanxe stanxe = cxeka;
static pmerenxe prvo{}, novo{};
static int32_t n{};

static inline uint32_t obrni_bajtove(uint32_t h) {
    uint32_t rezultat{};
    asm volatile("rev %0, %0" : "+r"(h));
    rezultat = h;
    return rezultat;
}
static void zapamti(uint16_t koliko) {
    novo = new tmerenxe();
    {
        auto& sa1 = *novo;
        sa1.vreme = srb::milisekunde();
        sa1.vrednost = koliko;
        sa1.sledecye = prvo;
    }
    prvo = novo;
}

}  // namespace program

extern "C" void TIM7_IRQHandler() {
    using namespace program;
    if ((TIM7->SR & TIM_SR_UIF) != 0) {
        TIM7->SR = ~TIM_SR_UIF;
        otkucaji = otkucaji + 1;
    }
}

extern "C" void srbin_glavni() {
    using namespace program;
    port.napravi(huart2);
    srb::postavi_ispis(huart2);
    senzor.napravi(hi2c1);
    srb::rezxim_pina(srb::lampica, srb::rpizlaz);
    HAL_TIM_Base_Start_IT(&htim7);

    srb::pisxired(u"Чип: ", broj_cxipa, u", обрнуто: ", obrni_bajtove(HAL_GetUIDw0()));
    if (senzor.postoji(adresa_senzora)) srb::pisxired(u"Сензор каже ", senzor.cxitaj_registar(adresa_senzora, 0x75));
    else srb::pisxired(u"Нема сензора.");

    while (true) {
        if (port.ima_bajt()) {
            const auto slucxaj1 = srb::znak_od(port.cxitaj_bajt());
            if (slucxaj1 == u'м' || slucxaj1 == u'М') stanxe = meri;
            else if (slucxaj1 >= u'0' && slucxaj1 <= u'9') stanxe = sxalxe;
            else stanxe = cxeka;
        }
        if (stanxe == meri || stanxe == sxalxe) {
            zapamti(srb::cxitaj_analogno(srb::a0));
            for (auto n1 : granice) {
                n = n1;
                if (prvo->vrednost > n) srb::pisxi(u"*");
            }
            srb::pisxired(u" ", srb::rniska(prvo->vrednost * 3.3f / 4095, 2), u" V");
        }
        // Обичан C++ може да се уметне било где; ћирилична имена су и овде дозвољена.
        if (otkucaji % 2 == 0) HAL_GPIO_TogglePin(GPIOA, GPIO_PIN_5);
        srb::sacxekaj(500);
    }
}

#pragma once
#include <vector>

#include "../biblioteka/srb_osciloskop.hpp"

namespace srb {
struct lazni_izlaz {
    std::vector<uint16_t> x, y;
    bool ukljucen = false;
    uint32_t u_sekundi = 0;
    int slika = 0;
};
extern lazni_izlaz izlaz;
extern uint64_t lazno_vreme_mks;
extern bool lazne_nozice[128];
extern int32_t lazni_adc[128];
}  // namespace srb

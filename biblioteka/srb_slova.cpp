// Слова од правих линија, за исписивање на осцилоскопу.
// Сваки знак је скуп потеза: пар цифара је тачка (х, у), а размак диже перо.
// Мрежа: у = 0 је врх слова, у = 6 линија писања, у = 7 репић (Ц, Џ, Ђ, запета).
#include "srb_osciloskop.hpp"

namespace srb {

// квачица: 0 нема, 1 „ˇ“ (Č Š Ž), 2 „´“ (Ć)
const char* potezi_znaka(char16_t znak, int& kvacica) {
    kvacica = 0;
    switch (veliko(znak)) {
        // ћирилица; слова истог облика деле исти запис са латиницом
        case u'А': case u'A': return "0602204246 0444";
        case u'Б': return "4000063645443303";
        case u'В': case u'B': return "0333424130000636454433";
        case u'Г': return "060040";
        case u'Д': return "07064647 1612203036";
        case u'Ђ': return "0030 1016 13223243463727";
        case u'Е': case u'E': return "40000646 0333";
        case u'Ж': return "2026 0046 4006";
        case u'З': return "0110304142334445361605 1333";
        case u'И': return "00064046";
        case u'Ј': case u'J': return "4045361605";
        case u'К': case u'K': return "0006 400346";
        case u'Л': return "061512204046";
        case u'Љ': return "0615112030365665645333";
        case u'М': case u'M': return "0600234046";
        case u'Н': case u'H': return "0006 4046 0343";
        case u'Њ': return "0006 303656656453 5303";
        case u'О': case u'O': return "103041453616050110";
        case u'П': return "06004046";
        case u'Р': case u'P': return "06003041423303";
        case u'С': case u'C': return "4130100105163645";
        case u'Т': case u'T': return "0040 2026";
        case u'Ћ': return "0030 1016 1322324346";
        case u'У': return "0024 40241606";
        case u'Ф': return "2026 113142433414030211";
        case u'Х': case u'X': return "0046 4006";
        case u'Ц': return "00064647 3036";
        case u'Ч': return "00021343 4046";
        case u'Џ': return "00064640 2627";
        case u'Ш': return "00066660 3036";
        // латиница
        case u'D': return "00063645413000";
        case u'Đ': return "00063645413000 0323";
        case u'F': return "060040 0333";
        case u'G': return "41301001051636454323";
        case u'I': return "0006";
        case u'L': return "000646";
        case u'N': return "06004640";
        case u'Q': return "103041453616050110 2446";
        case u'R': return "06003041423303 1346";
        case u'S': return "413010010213334445361605";
        case u'U': return "000516364540";
        case u'V': return "002640";
        case u'W': return "0016223640";
        case u'Y': return "002340 2326";
        case u'Z': return "00400646";
        case u'Č': kvacica = 1; return "4130100105163645";
        case u'Ć': kvacica = 2; return "4130100105163645";
        case u'Š': kvacica = 1; return "413010010213334445361605";
        case u'Ž': kvacica = 1; return "00400646";
        // цифре
        case u'0': return "103041453616050110 3214";
        case u'1': return "022026";
        case u'2': return "01103041420646";
        case u'3': return "0110304142334445361605 1333";
        case u'4': return "36300444";
        case u'5': return "400002324345361605";
        case u'6': return "30100105163645443303";
        case u'7': return "004016";
        case u'8': return "103041423344453616050413020110 1333";
        case u'9': return "16364541301001021343";
        // знаци
        case u'.': return "0515160605";
        case u',': return "151607";
        case u':': return "0112110201 0515160605";
        case u';': return "0112110201 151607";
        case u'!': return "0004 0506";
        case u'?': return "01103041422324 2526";
        case u'-': case u'–': case u'—': return "0333";
        case u'+': return "0343 2125";
        case u'=': return "0242 0444";
        case u'*': return "2125 0244 0442";
        case u'/': return "0640";
        case u'\\': return "0046";
        case u'(': return "10010516";
        case u')': return "00111506";
        case u'[': return "10000616";
        case u']': return "00101606";
        case u'<': return "310335";
        case u'>': return "013305";
        case u'\'': return "0002";
        case u'"': case u'„': case u'“': case u'”': return "0002 2022";
        case u'%': return "0640 0010110100 3545463635";
        case u'_': return "0646";
        case u'°': return "1021120110";
        case u' ': return "";
        default: return "0040460600";  // знак ког нема у списку је празан правоугаоник
    }
}

}  // namespace srb

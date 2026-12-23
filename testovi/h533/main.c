// Најмањи пројекат као из CubeMX-а: проверава да се све уклапа и стаје у H533RE.
// Не служи за спуштање на плочу, јер не подешава такт.
#include "main.h"
UART_HandleTypeDef huart2;
I2C_HandleTypeDef hi2c1;
TIM_HandleTypeDef htim7;
void srbin_glavni(void);
void SysTick_Handler(void) { HAL_IncTick(); }
int main(void) {
    HAL_Init();
    srbin_glavni();
    for (;;) {}
}

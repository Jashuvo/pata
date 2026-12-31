// Linux only: lets clang's newer Objective-C calls run on GCC's older runtime, for mac/tests/files_test.m.
#include <stddef.h>
__asm__(".globl objc_msgSend\nobjc_msgSend:\n"
        "push %rdi; push %rsi; push %rdx; push %rcx; push %r8; push %r9; push %rax\n"
        "sub $64, %rsp; movsd %xmm0, (%rsp); movsd %xmm1, 8(%rsp); movsd %xmm2, 16(%rsp); movsd %xmm3, 24(%rsp)\n"
        "call objc_msg_lookup@PLT\nmov %rax, %r11\n"
        "movsd (%rsp), %xmm0; movsd 8(%rsp), %xmm1; movsd 16(%rsp), %xmm2; movsd 24(%rsp), %xmm3; add $64, %rsp\n"
        "pop %rax; pop %r9; pop %r8; pop %rcx; pop %rdx; pop %rsi; pop %rdi\njmp *%r11\n");
void *objc_autoreleasePoolPush(void) { return NULL; }
void objc_autoreleasePoolPop(void *p) { (void)p; }
void __real___objc_exec_class(unsigned long *module);
void __wrap___objc_exec_class(unsigned long *module) { module[0] = 8; __real___objc_exec_class(module); }

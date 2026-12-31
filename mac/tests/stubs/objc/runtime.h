// Only what GNUstep's headers need, so that main.m can be checked under ARC on Linux.
#pragma once
#include <stddef.h>
#include <stdint.h>
#include <objc/objc.h>
typedef struct objc_method *Method;
typedef struct objc_ivar *Ivar;
typedef struct objc_property *objc_property_t;
struct objc_method_description { SEL name; char *types; };
Class objc_getClass(const char *name);
const char *class_getName(Class c);
const char *sel_getName(SEL s);
Class object_getClass(id o);

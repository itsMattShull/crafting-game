import sys, os
root = os.path.expanduser("~/Projects/regrowth-game/art")
for f in ("kit_machines.py", "mach_science.py", "mach_habitat.py"):
    p = os.path.join(root, "tools", f); exec(compile(open(p).read(), p, "exec"), globals())
for n in sys.argv[sys.argv.index("--") + 1:]:
    print("RESULT", build_machine(n, video=False), flush=True)

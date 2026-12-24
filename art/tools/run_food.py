import sys, os
root = os.path.expanduser("~/Projects/regrowth-game/art")
p = os.path.join(root, "tools", "kit_food.py"); exec(compile(open(p).read(), p, "exec"), globals())
for n in sys.argv[sys.argv.index("--") + 1:]:
    print("RESULT", run_food(n), flush=True)

"""Веза провера (Node) и преводиоца (Python): са улаза чита JSON списак задатака, на излаз враћа списак одговора."""
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
from prevodilac import prevedi, reci, slova  # noqa: E402
from prevodilac.parser import Parser  # noqa: E402


def uradi(z):
    if z['sta'] == 'prevedi':
        return prevedi(z['tekst'], z['cilj'], z['moduli'])
    if z['sta'] == 'pisanje':
        return [[g.od, str(g)] for g in Parser(z["tekst"]).greske]
    if z['sta'] == 'imena':
        return [slova.u_cpp_ime(i) for i in z['imena']]
    return {'rezervisane': sorted(reci.REZERVISANE), 'direktive': reci.DIREKTIVE_POTPROGRAMA, 'uputstva': sorted(reci.UPUTSTVA),
            'tipovi': {k: v[0] for k, v in reci.TIPOVI.items()}, 'ugradjeno': sorted(reci.UGRADJENO), 'azbuka': slova.AZBUKA}


print(json.dumps([uradi(z) for z in json.load(sys.stdin)]))

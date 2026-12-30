# federico toni

My personal site: [federicotoni.dev](https://federicotoni.dev)

A page that behaves like a car's control unit. An ASCII car is drawn character by character on a canvas, and a terminal answers real UDS requests over ISO-TP.

Plain HTML, CSS and JavaScript. No build step, no libraries, no third-party requests.

| File | What it does |
|---|---|
| `js/car.js` | Software 3D renderer: the car, its wiring and the messages running along it |
| `js/ecu.js` | A small UDS server and the terminal |
| `js/demos.js` | The project demos: the lying car, the flaws sorted by Foothold, the ageing queue, the Detour screenshots |

To try it locally:

```bash
python -m http.server 8123 --bind 127.0.0.1
```

Try `help` in the terminal, then `27 01`.

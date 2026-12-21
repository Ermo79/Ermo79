#!/bin/bash
# Reconstructs every Cestor-round with >= 8 Cities completed in seeds 5000-5399 (Gen I PT007 A1-A5, B5; Gen II G1-G6).
cd "$(dirname "$0")"
run(){ node reconstruct.js $1 $2 $3 $5 8 | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const o of JSON.parse(s))console.log(JSON.stringify(Object.assign({batch:process.argv[1]},o)))})' "$4"; }
for g in 94 96 156 284; do run gen1 1 3 A1 $g; done
for g in 94 181 314; do run gen1 1 4 A2 $g; done
for g in 22 145 211 223 256 365; do run gen1 1 6 A3 $g; done
run gen1 1 8 A4 228
for g in 35 146 189 359; do run gen1 1 10 A5 $g; done
for g in 77 282; do run gen1 2 10 B5 $g; done
for g in 28 67 91 94 145 200 208 209; do run gen2 1 3 G1 $g; done
for g in 7 28 125 181 197 203 217 256 284; do run gen2 1 6 G2 $g; done
for g in 181 231 372; do run gen2 1 8 G3 $g; done
for g in 114 152 181 209 309; do run gen2 1 10 G4 $g; done
for g in 136 335; do run gen2 2 6 G6 $g; done

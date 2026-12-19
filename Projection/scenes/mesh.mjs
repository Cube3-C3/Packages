        function rotatePoint3D(p, rx, ry, rz) {
            let { x, y, z } = p;
            if (rx !== 0) {
                const c = Math.cos(rx), s = Math.sin(rx);
                const ny = y * c - z * s;
                const nz = y * s + z * c;
                y = ny; z = nz;
            }
            if (ry !== 0) {
                const c = Math.cos(ry), s = Math.sin(ry);
                const nx = x * c + z * s;
                const nz = -x * s + z * c;
                x = nx; z = nz;
            }
            if (rz !== 0) {
                const c = Math.cos(rz), s = Math.sin(rz);
                const nx = x * c - y * s;
                const ny = x * s + y * c;
                x = nx; y = ny;
            }
            return { x, y, z };
        }

        function createShapeMesh(shapeType, size = 1.0) {
            const vertices = [];
            const edges = [];
            const faces = [];

            if (shapeType === 'box') {
                const w = 50 * size, h = 36 * size, d = 40 * size;
                vertices.push(
                    { x: -w, y: -h, z: -d }, { x: w, y: -h, z: -d },
                    { x: w, y: h, z: -d },   { x: -w, y: h, z: -d },
                    { x: -w, y: -h, z: d },  { x: w, y: -h, z: d },
                    { x: w, y: h, z: d },    { x: -w, y: h, z: d }
                );
                edges.push(
                    [0,1],[1,2],[2,3],[3,0],
                    [4,5],[5,6],[6,7],[7,4],
                    [0,4],[1,5],[2,6],[3,7]
                );
                faces.push([0,1,2,3], [4,5,6,7], [0,1,5,4], [2,3,7,6], [1,2,6,5], [0,3,7,4]);
            } else if (shapeType === 'sphere') {
                const r = 44 * size, rings = 8, segs = 16;
                for (let i = 0; i <= rings; i++) {
                    const theta = (i / rings) * Math.PI;
                    const y = Math.cos(theta) * r;
                    const sinT = Math.sin(theta);
                    for (let j = 0; j < segs; j++) {
                        const phi = (j / segs) * Math.PI * 2;
                        vertices.push({ x: Math.cos(phi) * sinT * r, y, z: Math.sin(phi) * sinT * r });
                    }
                }
                for (let i = 0; i < rings; i++) {
                    for (let j = 0; j < segs; j++) {
                        const nextJ = (j + 1) % segs;
                        const a = i * segs + j, b = i * segs + nextJ;
                        const c = (i + 1) * segs + nextJ, d = (i + 1) * segs + j;
                        if (i > 0 && i < rings) edges.push([a, b]);
                        if (j % 2 === 0) edges.push([a, d]);
                        faces.push([a, b, c, d]);
                    }
                }
            } else if (shapeType === 'cylinder') {
                const r = 40 * size, h = 42 * size, segs = 20;
                for (let j = 0; j < segs; j++) {
                    const a = (j / segs) * Math.PI * 2;
                    vertices.push({ x: Math.cos(a) * r, y: h, z: Math.sin(a) * r });
                }
                for (let j = 0; j < segs; j++) {
                    const a = (j / segs) * Math.PI * 2;
                    vertices.push({ x: Math.cos(a) * r, y: -h, z: Math.sin(a) * r });
                }
                const topFace = [], botFace = [];
                for (let j = 0; j < segs; j++) {
                    const next = (j + 1) % segs;
                    edges.push([j, next], [segs + j, segs + next]);
                    if (j % 2 === 0) edges.push([j, segs + j]);
                    faces.push([j, next, segs + next, segs + j]);
                    topFace.push(j);
                    botFace.push(segs + j);
                }
                faces.push(topFace, botFace);
            } else if (shapeType === 'ring') {
                const rOut = 46 * size, rIn = 26 * size, h = 22 * size, segs = 20;
                for (let ringIdx = 0; ringIdx < 4; ringIdx++) {
                    const rad = (ringIdx % 2 === 0) ? rOut : rIn;
                    const yy = (ringIdx < 2) ? h : -h;
                    for (let j = 0; j < segs; j++) {
                        const a = (j / segs) * Math.PI * 2;
                        vertices.push({ x: Math.cos(a) * rad, y: yy, z: Math.sin(a) * rad });
                    }
                }
                for (let j = 0; j < segs; j++) {
                    const next = (j + 1) % segs;
                    edges.push([j, next], [segs + j, segs + next], [2 * segs + j, 2 * segs + next], [3 * segs + j, 3 * segs + next]);
                    if (j % 2 === 0) {
                        edges.push([j, 2 * segs + j], [segs + j, 3 * segs + j], [j, segs + j]);
                    }
                    faces.push([j, next, 2 * segs + next, 2 * segs + j], [j, next, segs + next, segs + j]);
                }
            } else if (shapeType === 'cone') {
                const r = 42 * size, h = 48 * size, segs = 20;
                vertices.push({ x: 0, y: h, z: 0 });
                const baseFace = [];
                for (let j = 0; j < segs; j++) {
                    const a = (j / segs) * Math.PI * 2;
                    vertices.push({ x: Math.cos(a) * r, y: -h, z: Math.sin(a) * r });
                    baseFace.push(j + 1);
                }
                for (let j = 0; j < segs; j++) {
                    const cur = j + 1, next = ((j + 1) % segs) + 1;
                    edges.push([cur, next]);
                    if (j % 2 === 0) edges.push([0, cur]);
                    faces.push([0, cur, next]);
                }
                faces.push(baseFace);
            } else if (shapeType === 'dumbbell') {
                const span = 54 * size, rodR = 7 * size, diskR = 28 * size, diskThick = 13 * size, segs = 14;
                const addCylX = (xStart, xEnd, rad) => {
                    const baseIdx = vertices.length;
                    for (let j = 0; j < segs; j++) {
                        const a = (j / segs) * Math.PI * 2;
                        vertices.push({ x: xStart, y: Math.cos(a) * rad, z: Math.sin(a) * rad });
                    }
                    for (let j = 0; j < segs; j++) {
                        const a = (j / segs) * Math.PI * 2;
                        vertices.push({ x: xEnd, y: Math.cos(a) * rad, z: Math.sin(a) * rad });
                    }
                    const cap1 = [], cap2 = [];
                    for (let j = 0; j < segs; j++) {
                        const next = (j + 1) % segs;
                        edges.push([baseIdx + j, baseIdx + next], [baseIdx + segs + j, baseIdx + segs + next]);
                        if (j % 2 === 0) edges.push([baseIdx + j, baseIdx + segs + j]);
                        faces.push([baseIdx + j, baseIdx + next, baseIdx + segs + next, baseIdx + segs + j]);
                        cap1.push(baseIdx + j);
                        cap2.push(baseIdx + segs + j);
                    }
                    faces.push(cap1, cap2);
                };
                addCylX(-span + diskThick, span - diskThick, rodR);
                addCylX(-span, -span + diskThick, diskR);
                addCylX(span - diskThick, span, diskR);
            }

            return { vertices, edges, faces };
        }


export {rotatePoint3D, createShapeMesh};

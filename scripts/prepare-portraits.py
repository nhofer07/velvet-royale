"""Trim the CC0 Mint busts to head and upper neck and pack them for the browser."""
import argparse
import base64
import json
from pathlib import Path
import struct
import subprocess
import tempfile

from importlib import import_module

assets = import_module('prepare-heads')


def export(path, lower, center, span, depth):
    doc, buffer = assets.load_glb(path)
    primitive = doc['meshes'][0]['primitives'][0]

    def read(index, fmt):
        accessor = doc['accessors'][index]
        view = doc['bufferViews'][accessor['bufferView']]
        fmt = struct.Struct('<' + fmt)
        start = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
        stride = view.get('byteStride', fmt.size)
        return [fmt.unpack_from(buffer, start+i*stride) for i in range(accessor['count'])]

    positions = read(primitive['attributes']['POSITION'], 'fff')
    uv = read(primitive['attributes']['TEXCOORD_0'], 'ff')
    normals = read(primitive['attributes']['NORMAL'], 'fff')
    index_format = 'I' if doc['accessors'][primitive['indices']]['componentType'] == 5125 else 'H'
    faces = [i for i, in read(primitive['indices'], index_format)]

    # Clip intersecting triangles to the plane. Preserve UV seams when welding.
    records, indices, lookup = [], [], {}
    for i in range(0, len(faces), 3):
        triangle = [positions[j]+uv[j]+normals[j] for j in faces[i:i+3]]
        polygon = []
        for a,b in zip(triangle,triangle[1:]+triangle[:1]):
            if a[1]>=lower:
                polygon.append(a)
            if (a[1]>=lower)!=(b[1]>=lower):
                fraction = (lower-a[1])/(b[1]-a[1])
                polygon.append(tuple(x+(y-x)*fraction for x,y in zip(a,b)))
        corners = []
        for vertex in polygon:
            # Preserve the source triangles, true UV seams and normal splits.
            # The compact input is already a game-ready scan; collapsing nearby
            # vertices in unrelated triangles tears the surface at UV islands.
            key = tuple(round(component, 7) for component in vertex)
            if key not in lookup:
                lookup[key] = len(records)
                records.append(vertex)
            corners.append(lookup[key])
        for j in range(1,len(corners)-1):
            face = [corners[0],corners[j],corners[j+1]]
            if len(set(face))==3:
                # Quantization can collapse tiny boundary triangles; omit only
                # those with exactly zero area in the stored coordinates.
                a,b,c = [tuple(round(x*10000) for x in records[i][:3]) for i in face]
                u = [x-y for x,y in zip(b,a)]
                v = [x-y for x,y in zip(c,a)]
                if any(u[(j+1)%3]*v[(j+2)%3]-u[(j+2)%3]*v[(j+1)%3] for j in range(3)):
                    indices.extend(face)

    image = doc['images'][doc['textures'][0]['source']]
    view = doc['bufferViews'][image['bufferView']]
    start = view.get('byteOffset',0)
    with tempfile.TemporaryDirectory() as work:
        source, resized = Path(work)/'source.jpg', Path(work)/'portrait.jpg'
        source.write_bytes(buffer[start:start+view['byteLength']])
        subprocess.run(['sips','-Z','768','-s','formatOptions','86',str(source),'--out',str(resized)],
                       check=True,stdout=subprocess.DEVNULL)
        texture = base64.b64encode(resized.read_bytes()).decode()

    return {
        'position': assets.encode([round(c*10000) for v in records for c in v[:3]],'h'),
        'normal': assets.encode([round(max(-1,min(1,c))*127) for v in records for c in v[5:]],'b'),
        'uv': assets.encode([round(max(0,min(1,c))*4095) for v in records for c in v[3:5]],'H'),
        'indices': assets.encode(indices,'H'),
        'texture': 'data:image/jpeg;base64,'+texture,
        'neck': [lower,center,span,depth],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('asian',type=Path)
    parser.add_argument('short',type=Path)
    parser.add_argument('european',type=Path)
    parser.add_argument('man',type=Path)
    parser.add_argument('output',type=Path)
    args = parser.parse_args()
    portraits = {'asian': export(args.asian,-.580,-.174,.296,.356),
                 'short': export(args.short,-.565,-.198,.319,.335),
                 'european': export(args.european,-.570,-.134,.292,.307),
                 'man': export(args.man,-.510,-.145,.322,.360)}
    args.output.write_text(json.dumps(portraits,separators=(',',':'))+'\n')


if __name__=='__main__':
    main()

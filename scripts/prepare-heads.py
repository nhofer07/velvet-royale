"""Export the textured heads of the two CC BY 4.0 Vinish Base Bodies."""
import argparse
import base64
import json
from pathlib import Path
import struct


def encode(values, component):
    return base64.b64encode(struct.pack('<' + component * len(values), *values)).decode()


def load_glb(path):
    with path.open('rb') as source:
        magic, version, _ = struct.unpack('<4sII', source.read(12))
        if (magic, version) != (b'glTF', 2):
            raise ValueError(f'Expected a glTF 2.0 binary: {path}')
        length, _ = struct.unpack('<II', source.read(8))
        data = json.loads(source.read(length))
        length, _ = struct.unpack('<II', source.read(8))
        return data, source.read(length)


def export(path, cutoff):
    data, binary = load_glb(path)

    def accessor(index):
        info = data['accessors'][index]
        view = data['bufferViews'][info['bufferView']]
        count = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[info['type']]
        layout = struct.Struct('<' + {5123: 'H', 5125: 'I', 5126: 'f'}[info['componentType']] * count)
        start = view.get('byteOffset', 0) + info.get('byteOffset', 0)
        stride = view.get('byteStride', layout.size)
        return [layout.unpack_from(binary, start + i * stride) for i in range(info['count'])]

    images = []
    for image in data['images'][:5]:
        view = data['bufferViews'][image['bufferView']]
        start = view.get('byteOffset', 0)
        images.append('data:' + image['mimeType'] + ';base64,' +
                      base64.b64encode(binary[start:start + view['byteLength']]).decode())

    groups = []
    for primitive in data['meshes'][0]['primitives'][:6]:
        material = data['materials'][primitive['material']]
        attrs = primitive['attributes']
        positions = accessor(attrs['POSITION'])
        normals = accessor(attrs['NORMAL'])
        uv = accessor(attrs['TEXCOORD_0']) if 'TEXCOORD_0' in attrs else None
        faces = [i for i, in accessor(primitive['indices'])]
        if primitive['material'] == 0:
            faces = [v for i in range(0, len(faces), 3)
                     if min(positions[v][1] for v in faces[i:i + 3]) >= cutoff - .016
                     and max(positions[v][1] for v in faces[i:i + 3]) >= cutoff - .002
                     for v in faces[i:i + 3]]
            neck = [positions[v] for v in set(faces) if abs(positions[v][1] - cutoff) < .008]
            if not neck:
                raise ValueError(f'No neck contour in {path}')
            x, _, z = zip(*neck)
            landmark = [(min(z) + max(z)) / 2, max(x), (max(z) - min(z)) / 2]
        used = list(dict.fromkeys(faces))
        index = {vertex: i for i, vertex in enumerate(used)}
        pbr = material['pbrMetallicRoughness']
        groups.append({
            'position': encode([round(c * 10000) for v in used for c in positions[v]], 'h'),
            'normal': encode([round(c * 32767) for v in used for c in normals[v]], 'h'),
            'uv': encode([round(max(0, min(1, c)) * 65535) for v in used for c in uv[v]], 'H') if uv else None,
            'index': encode([index[v] for v in faces], 'H'),
            'color': pbr.get('baseColorFactor', [1, 1, 1])[:3],
            'roughness': pbr['roughnessFactor'],
            'map': pbr.get('baseColorTexture', {}).get('index'),
            'normalMap': material.get('normalTexture', {}).get('index'),
            'doubleSided': material.get('doubleSided', False),
        })
    return {'groups': groups, 'images': images, 'cutoff': cutoff, 'neck': landmark,
            'credit': data['asset']['copyright']}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('man', type=Path)
    parser.add_argument('woman', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    result = {'male': export(args.man, 1.53), 'female': export(args.woman, 1.43)}
    args.output.write_text(json.dumps(result, separators=(',', ':')) + '\n')


if __name__ == '__main__':
    main()

"""Export compact meshes from the two CC BY 4.0 Vinish Base Bodies."""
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
        count = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[info['type']]
        layout = struct.Struct('<' + {5121: 'B', 5123: 'H', 5125: 'I', 5126: 'f'}[info['componentType']] * count)
        start = view.get('byteOffset', 0) + info.get('byteOffset', 0)
        stride = view.get('byteStride', layout.size)
        return [layout.unpack_from(binary, start + i * stride) for i in range(info['count'])]

    images = []
    for image in data['images'][:5]:
        view = data['bufferViews'][image['bufferView']]
        start = view.get('byteOffset', 0)
        images.append('data:' + image['mimeType'] + ';base64,' +
                      base64.b64encode(binary[start:start + view['byteLength']]).decode())

    world_points = {}
    nodes = data['nodes']
    def points(node, origin):
        current = [a + b for a, b in zip(origin, nodes[node].get('translation', [0, 0, 0]))]
        world_points[node] = current
        for child in nodes[node].get('children', []):
            points(child, current)
    for node in data['scenes'][data.get('scene', 0)]['nodes']:
        points(node, [0, 0, 0])
    skeleton = [[nodes[i]['name'], world_points[i]] for i in data['skins'][0]['joints']]

    def collapse(faces, positions, spacing):
        cells = {}
        result = []
        seen = set()
        for i in range(0, len(faces), 3):
            triangle = []
            for v in faces[i:i + 3]:
                p = positions[v]
                size = spacing(p)
                key = (size, *(round(c / size) for c in p))
                triangle.append(cells.setdefault(key, v))
            canonical = tuple(sorted(triangle))
            if len(set(triangle)) == 3 and canonical not in seen:
                seen.add(canonical)
                result.extend(triangle)
        return result

    groups = []
    body = None
    for primitive in data['meshes'][0]['primitives'][:6]:
        material = data['materials'][primitive['material']]
        attrs = primitive['attributes']
        positions = accessor(attrs['POSITION'])
        normals = accessor(attrs['NORMAL'])
        uv = accessor(attrs['TEXCOORD_0']) if 'TEXCOORD_0' in attrs else None
        faces = [i for i, in accessor(primitive['indices'])]
        if primitive['material'] == 0:
            def intact(faces, positions):
                # Keep UV islands, anatomical folds and the real garment edge.
                # Only discard faces that are degenerate after quantization.
                points = [tuple(round(c*10000) for c in p) for p in positions]
                result = []
                for i in range(0,len(faces),3):
                    a,b,c = (points[v] for v in faces[i:i+3])
                    u = [x-y for x,y in zip(b,a)]
                    v = [x-y for x,y in zip(c,a)]
                    if any(u[(j+1)%3]*v[(j+2)%3]-u[(j+2)%3]*v[(j+1)%3] for j in range(3)):
                        result.extend(faces[i:i+3])
                return result
            body_faces = intact(faces, positions)
            skin_count = len(body_faces)
            skin_size = len(positions)
            garment = data['meshes'][0]['primitives'][6]
            garment_attributes = garment['attributes']
            garment_positions = accessor(garment_attributes['POSITION'])
            garment_faces = [i for i, in accessor(garment['indices'])]
            body_faces += [v+skin_size for v in intact(garment_faces, garment_positions)]
            body_positions = positions + garment_positions
            body_uv = uv + accessor(garment_attributes['TEXCOORD_0'])
            vertices = list(dict.fromkeys(body_faces))
            index = {v: i for i, v in enumerate(vertices)}
            joints = accessor(attrs['JOINTS_0']) + accessor(garment_attributes['JOINTS_0'])
            weights = accessor(attrs['WEIGHTS_0']) + accessor(garment_attributes['WEIGHTS_0'])
            body = {
                'position': encode([round(c*10000) for v in vertices for c in body_positions[v]], 'h'),
                'uv': encode([round(max(0,min(1,c))*65535) for v in vertices for c in body_uv[v]], 'H'),
                'index': encode([index[v] for v in body_faces], 'H'),
                'joints': encode([c for v in vertices for c in joints[v]], 'B'),
                'weights': encode([round(c/257) for v in vertices for c in weights[v]], 'B'),
                'skinCount': skin_count,
                'skeleton': skeleton
            }
            neck = [p for p in positions if abs(p[0]) < .072 and abs(p[1] - cutoff) < .008]
            if not neck:
                raise ValueError(f'No neck contour in {path}')
            x, _, z = zip(*neck)
            landmark = [(min(z) + max(z)) / 2, max(x), (max(z) - min(z)) / 2]
            continue
        if primitive['material'] == 5:
            faces = collapse(faces, positions, lambda p: .0038)
        used = list(dict.fromkeys(faces))
        index = {vertex: i for i, vertex in enumerate(used)}
        pbr = material['pbrMetallicRoughness']
        groups.append({
            'material': primitive['material'],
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
    return {'groups': groups, 'body': body, 'images': images, 'cutoff': cutoff, 'neck': landmark,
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

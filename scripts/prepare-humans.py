"""Pack the CC0 MakeHuman mesh, morphs, and skin weights for the browser."""
import argparse
import array
import base64
import collections
import json
import math
from pathlib import Path
import sys

VARIANTS = [
    ('staff', 'caucasian-male-young', 1.77),
    ('guest', 'asian-female-young', 1.68),
    ('amber', 'caucasian-female-young', 1.68),
    ('jade', 'african-female-young', 1.71),
    ('rose', 'asian-female-young', 1.65),
]
BODY_BONES = ['root', 'spine05', 'spine02', 'spine01', 'neck01', 'head']
LIMB_BONES = ['upperarm01', 'lowerarm01', 'wrist', 'upperleg01', 'lowerleg01', 'foot']
FINGERS = [f'finger{finger}-{joint}' for finger in range(1, 6) for joint in range(1, 4)]
BONES = BODY_BONES + [f'{name}.{side}' for side in 'LR' for name in LIMB_BONES + FINGERS]


def pack(values, kind):
    data = array.array(kind, values)
    if sys.byteorder == 'big':
        data.byteswap()
    return base64.b64encode(data.tobytes()).decode()


def load_mesh(folder):
    vertices, faces = [], []
    group = ''
    for line in (folder / 'base.obj').read_text().splitlines():
        bits = line.split()
        if not bits:
            continue
        if bits[0] == 'v':
            vertices.append(tuple(map(float, bits[1:4])))
        elif bits[0] == 'g':
            group = bits[1]
        elif bits[0] == 'f' and group in {'body', 'helper-l-eye', 'helper-r-eye'}:
            polygon = [int(value.split('/')[0])-1 for value in bits[1:]]
            for i in range(1, len(polygon)-1):
                faces.append((group, (polygon[0], polygon[i], polygon[i+1])))
    return vertices, faces


def cross(a, b):
    return a[0]*b[1]-a[1]*b[0]


def surface_sampler(vertices, faces):
    triangles = []
    for group, face in faces:
        if group == 'body':
            heights = [vertices[i][1] for i in face]
            triangles.append((min(heights), max(heights), face))
    sections = {}

    def section(y):
        key = round(y/.003)
        if key in sections:
            return sections[key]
        level = key*.003
        output = []
        for lower, upper, face in triangles:
            if not lower <= level < upper:
                continue
            points = []
            for a, b in zip(face, (*face[1:], face[0])):
                pa, pb = vertices[a], vertices[b]
                if not min(pa[1], pb[1]) <= level < max(pa[1], pb[1]):
                    continue
                mix = (level-pa[1])/(pb[1]-pa[1])
                points.append(((pa[0]+(pb[0]-pa[0])*mix, pa[2]+(pb[2]-pa[2])*mix), a if mix<.5 else b))
            if len(points) == 2:
                output.append(points)
        sections[key] = output
        return output

    def sample(y, angle, center, farthest=False):
        ray = (math.sin(angle), math.cos(angle))
        hits = []
        for (start, pi), (end, qi) in section(y):
            delta = (end[0]-start[0], end[1]-start[1])
            relative = (start[0], start[1]-center)
            denominator = cross(ray, delta)
            if abs(denominator)<1e-8:
                continue
            distance = cross(relative, delta)/denominator
            along = cross(relative, ray)/denominator
            if .018<distance<.25 and 0<=along<=1:
                hits.append((distance, pi if along<.5 else qi))
        if not hits:
            return None
        return (max if farthest else min)(hits)

    return sample


def contour_sections(sample, low, high, center, steps, rows, padding, hair=False):
    sections = []
    for i in range(rows):
        section = []
        for j in range(steps):
            angle = j/steps*math.tau
            fraction = i/(rows-1)
            y = low(angle)+(high(angle)-low(angle))*fraction
            hit = sample(y,angle,center,hair)
            if hit is None:
                for delta in (-.004,.004,-.009,.009,-.016,.016):
                    hit = sample(y+delta,angle,center,hair)
                    if hit:
                        break
            if hit is None:
                raise ValueError(f'No surface near {y:.3f} at {angle:.2f}')
            section.append([hit[0]+padding,hit[1],y])
        sections.append(section)
    for section in sections:
        radii = [desc[0] for desc in section]
        for j, desc in enumerate(section):
            previous, following = radii[(j-1)%steps], radii[(j+1)%steps]
            desc[0] = (desc[0]*4+previous+following)/6 if hair else max(desc[0],(desc[0]*2+previous+following)/4)
    return sections


def make_variant(base, faces, folder, target, height, rig, weights, dancer):
    vertices = [list(vertex) for vertex in base]
    for line in (folder / f'{target}.target').read_text().splitlines():
        if line and not line.startswith('#'):
            index, x, y, z = line.split()
            for axis, delta in enumerate(map(float, (x, y, z))):
                vertices[int(index)][axis] += delta
    body = {i for group, face in faces if group == 'body' for i in face}
    floor = min(vertices[i][1] for i in body)
    crown = max(vertices[i][1] for i in body)
    factor = height/(crown-floor)
    vertices = [(x*factor, (y-floor)*factor, z*factor) for x, y, z in vertices]

    def center(name):
        points = rig['joints'][name]
        return [sum(vertices[i][axis] for i in points)/len(points) for axis in range(3)]

    rests = [center(rig['bones'][name]['head']) for name in BONES]
    idx = {name: index for index, name in enumerate(BONES)}
    parents = []
    for name in BONES:
        parent = rig['bones'][name]['parent']
        while parent and parent not in idx:
            parent = rig['bones'][parent]['parent']
        parents.append(idx[parent] if parent else -1)

    influence = collections.defaultdict(collections.Counter)
    for name, entries in weights.items():
        dest = name
        while dest not in idx:
            dest = rig['bones'].get(dest, {}).get('parent') or 'root'
        for vertex, weight in entries:
            influence[vertex][idx[dest]] += weight

    # Dress through material regions on the continuous, skinned surface.
    groups = [[] for _ in range(8)]
    face_zone = center(rig['bones']['head']['head'])[1]
    mouth = center('oris03.L____head') if 'oris03.L____head' in rig['joints'] else [0, face_zone+.002, .149]
    sole_height = rests[idx['foot.L']][1]
    coat_floor = rests[idx['root']][1]-.035
    neck_height = rests[idx['neck01']][1]
    sleeve_end = rests[idx['wrist.L']][0]-.045
    chest = rests[idx['upperarm01.L']][1]-.12
    waist = rests[idx['root']][1]+.045

    def material(group, position):
        if group != 'body':
            return 5
        x, y, _ = position
        if y < sole_height+.008:
            return 3
        if dancer:
            top = chest-.064 < y < chest+.044 and x < .142
            bottom = waist-.064 < y < waist+.048 and x < .164
            return 1 if top or bottom else 0
        if y < coat_floor:
            return 2
        if y < neck_height-.013 and x < sleeve_end+.006:
            return 1
        return 0

    # Compact small triangles while keeping the facial and hand topology.
    remap, slots, points = {}, {}, []
    for group, face in faces:
        centroid = [sum(vertices[i][axis] for i in face)/3 for axis in range(3)]
        mat = material(group, (abs(centroid[0]), centroid[1], centroid[2]))
        tri = []
        for vertex in face:
            if vertex not in remap:
                x, y, z = vertices[vertex]
                spacing = .0024 if y>neck_height or abs(x)>sleeve_end else .0074
                key = (group, spacing, round(x/spacing), round(y/spacing), round(z/spacing))
                if key not in slots:
                    slots[key] = len(points)
                    points.append(vertex)
                remap[vertex] = slots[key]
            tri.append(remap[vertex])
        if len(set(tri)) == 3:
            groups[mat].extend(tri)

    pos, links, blend = [], [], []

    def append_vertex(position, vertex, force_head=False):
        index = len(pos)//3
        pos.extend(round(value*10000) for value in position)
        ranking = [(idx['head'],1)] if force_head else (influence[vertex].most_common(4) or [(idx['head'] if position[1]>face_zone else 0,1)])
        total = sum(weight for _, weight in ranking)
        scaled = [round(weight/total*255) for _, weight in ranking]
        scaled[0] += 255-sum(scaled)
        blend.extend(scaled+[0]*(4-len(scaled)))
        links.extend([index for index, _ in ranking]+[0]*(4-len(ranking)))
        return index

    for vertex in points:
        x, y, z = vertices[vertex]
        if not dancer and material('body', (abs(x), y, z)) == 1:
            # Give the tailored fabric clearance at the shoulders and waist.
            edge = min(1, max(0, (sleeve_end+.006-abs(x))/.052),
                    max(0, (neck_height-.013-y)/.085), max(0, (y-coat_floor)/.05))
            x *= 1+.067*edge
            z += (z-.019)*.13*edge
        append_vertex((x,y,z),vertex)

    sample = surface_sampler(vertices,faces)

    def mesh_shell(low,high,center,padding,group,hair=False):
        steps, rows = (48,19) if hair else (56,16)
        sections = contour_sections(sample,low,high,center,steps,rows,padding,hair)
        start = len(pos)//3
        for i, section in enumerate(sections):
            for j, (radius, original, y) in enumerate(section):
                angle = j/steps*math.tau
                if hair:
                    radius += .0013*math.sin(13*angle+i*.24)
                    if i==rows-1:
                        y=height+.010
                        radius=.001
                append_vertex((math.sin(angle)*radius,y,center+math.cos(angle)*radius),original,hair)
                if i:
                    a = start+(i-1)*steps+j
                    b = start+(i-1)*steps+(j+1)%steps
                    material = 6 if not hair and (i==1 or i==rows-1) else group
                    groups[material].extend((a,b,a+steps,b,b+steps,a+steps))

    head_z = rests[idx['head']][2]
    fringe = .057 if '-male-' in target else .074
    mesh_shell(lambda a:height-(fringe+.100*((1-math.cos(a))/2)**.80+.021*math.sin(a)+.007*math.sin(3*a)),
        lambda _a:height-.006,head_z,.0063,7,True)
    if dancer:
        mesh_shell(lambda a:chest-.087+.008*math.cos(a),lambda a:chest+.070+.021*math.cos(2*a),.035,.010,1)
        mesh_shell(lambda a:waist-.070-.024*(1-abs(math.sin(a))),lambda a:waist+.066,.018,.010,1)

    else:
        panel_center = .021
        rows, columns = 21, 17

        def front_panel(low, high, edges, group, padding):
            start = len(pos)//3
            for row in range(rows):
                progress = row/(rows-1)
                y = low+(high-low)*progress
                left, right = edges(progress)
                for column in range(columns):
                    angle = left+(right-left)*column/(columns-1)
                    radius, original = sample(y,angle,panel_center) or sample(y-.009,angle,panel_center)
                    radius *= 1.095
                    append_vertex((math.sin(angle)*radius,y,panel_center+math.cos(angle)*radius+padding),original)
                    if row and column:
                        a = start+(row-1)*columns+column-1
                        groups[group].extend((a,a+1,a+columns,a+1,a+columns+1,a+columns))

        opening_low = neck_height-.195
        opening_high = neck_height-.014
        def opening(progress):
            return .052+.39*progress
        front_panel(opening_low,opening_high,lambda t:(-opening(t),opening(t)),4,.007)
        for side in (-1,1):
            def lapel(t):
                inside = opening(t)-.016
                outside = inside+.13+.29*math.sin(math.pi*t)
                return (inside,outside) if side==1 else (-outside,-inside)
            front_panel(opening_low,opening_high,lapel,6,.010)
        front_panel(opening_low+.02,opening_high-.032,lambda t: (-.065-.035*t,.065+.035*t),6,.013)

    return {
        'joints': [[name, parent, [round(x, 5) for x in point]] for name, parent, point in zip(BONES, parents, rests)],
        'vertex': pack(pos, 'h'), 'skin': pack(links, 'B'), 'weight': pack(blend, 'B'),
        'faces': pack([x for group in groups for x in group], 'H'),
        'groups': [len(group) for group in groups],
        'eyes': [[round(x, 5) for x in center(rig['bones'][f'eye.{s}']['head'])] for s in 'LR'],
        'height': height, 'dancer': dancer,
        'mouth': [0, round(mouth[1], 5), round(mouth[2], 5)],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    base, faces = load_mesh(args.source)
    rig = json.loads((args.source/'default.mhskel').read_text())
    weights = json.loads((args.source/'default_weights.mhw').read_text())['weights']
    data = {name: make_variant(base, faces, args.source, target, height, rig, weights, name not in {'staff', 'guest'})
            for name, target, height in VARIANTS}
    args.output.write_text(json.dumps(data, separators=(',', ':'))+'\n')


if __name__ == '__main__':
    main()

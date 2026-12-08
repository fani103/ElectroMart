import sys

def gravity(g):
    R, C = len(g), len(g[0])
    for j in range(C):
        cnt = sum(1 for i in range(R) if g[i][j] == '*')
        for i in range(R):
            g[i][j] = '*' if i >= R - cnt else '.'
    return g

def rotate_right(g):
    R, C = len(g), len(g[0])
    return [[g[R - 1 - j][i] for j in range(R)] for i in range(C)]

def rotate_left(g):
    R, C = len(g), len(g[0])
    return [[g[j][C - 1 - i] for j in range(R)] for i in range(C)]

def main():
    data = sys.stdin.read().split()
    idx = 0
    m, n = int(data[idx]), int(data[idx + 1])
    idx += 2
    g = []
    for _ in range(m):
        g.append(data[idx:idx + n])
        idx += n
    k = int(data[idx])
    idx += 1
    g = gravity(g)
    for _ in range(k):
        d = data[idx]
        idx += 1
        g = rotate_right(g) if d == 'right' else rotate_left(g)
        g = gravity(g)
    print("\n".join(" ".join(row) for row in g))

main()
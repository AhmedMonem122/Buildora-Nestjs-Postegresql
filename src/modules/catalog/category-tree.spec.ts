import { buildCategoryTree, wouldCreateCycle } from './category-tree.js';

describe('buildCategoryTree', () => {
  it('builds nested tree with sorted siblings and empty children', () => {
    const rows = [
      {
        id: '2',
        name: 'B',
        parentId: null,
        status: 'ACTIVE',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: '1',
        name: 'A',
        parentId: null,
        status: 'ACTIVE',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: '3',
        name: 'A-child',
        parentId: '1',
        status: 'ACTIVE',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];

    const tree = buildCategoryTree(rows);

    expect(tree.map((node) => node.name)).toEqual(['A', 'B']);
    expect(tree[0].children.map((node) => node.name)).toEqual(['A-child']);
    expect(tree[1].children).toEqual([]);
  });

  it('handles deep chains iteratively', () => {
    const rows = [];
    for (let i = 0; i < 1000; i += 1) {
      rows.push({
        id: `n${i}`,
        name: `n${i}`,
        parentId: i === 0 ? null : `n${i - 1}`,
        status: 'ACTIVE',
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }

    const tree = buildCategoryTree(rows);
    let depth = 0;
    let current = tree[0];
    while (current.children.length > 0) {
      current = current.children[0];
      depth += 1;
    }
    expect(depth).toBe(999);
  });
});

describe('wouldCreateCycle', () => {
  it('detects direct and indirect cycles', () => {
    const parentById = new Map<string, string | null>([
      ['a', null],
      ['b', 'a'],
      ['c', 'b'],
    ]);

    expect(wouldCreateCycle('a', 'c', parentById)).toBe(true);
    expect(wouldCreateCycle('a', 'b', parentById)).toBe(true);
    expect(wouldCreateCycle('c', 'a', parentById)).toBe(false);
  });

  it('handles null parent', () => {
    const parentById = new Map<string, string | null>([['a', null]]);
    expect(wouldCreateCycle('a', 'x', parentById)).toBe(false);
  });
});

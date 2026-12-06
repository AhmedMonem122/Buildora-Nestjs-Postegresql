export interface CategoryTreeNodeSource {
  id: string;
  name: string;
  parentId: string | null;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface CategoryTreeNode extends CategoryTreeNodeSource {
  children: CategoryTreeNode[];
}

function compareNodes(left: CategoryTreeNode, right: CategoryTreeNode): number {
  if (left.name < right.name) {
    return -1;
  }
  if (left.name > right.name) {
    return 1;
  }
  if (left.id < right.id) {
    return -1;
  }
  if (left.id > right.id) {
    return 1;
  }
  return 0;
}

/**
 * Builds a category tree iteratively. Rows may arrive in any order; children
 * are sorted by name ASC, then id ASC, as required by the admin contract.
 */
export function buildCategoryTree(rows: readonly CategoryTreeNodeSource[]): CategoryTreeNode[] {
  const nodes = rows.map((row) => ({ ...row, children: [] as CategoryTreeNode[] }));
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const roots: CategoryTreeNode[] = [];

  for (const node of nodes) {
    if (node.parentId === null) {
      roots.push(node);
      continue;
    }

    const parent = byId.get(node.parentId);
    if (parent) {
      parent.children.push(node);
    } else {
      // Defensive: an orphaned row is treated as a root rather than dropped.
      roots.push(node);
    }
  }

  const stack: CategoryTreeNode[] = [...roots];
  while (stack.length > 0) {
    const node = stack.pop() as CategoryTreeNode;
    node.children.sort(compareNodes);
    stack.push(...node.children);
  }
  roots.sort(compareNodes);

  return roots;
}

/**
 * Iterative descendant-cycle detection. Moving `targetId` under `proposedParentId`
 * creates a cycle when the proposed parent is the target or any of its
 * descendants.
 */
export function wouldCreateCycle(
  targetId: string,
  proposedParentId: string,
  parentById: ReadonlyMap<string, string | null>,
): boolean {
  const visited = new Set<string>();
  let current: string | null = proposedParentId;

  while (current !== null) {
    if (current === targetId) {
      return true;
    }
    if (visited.has(current)) {
      return true;
    }
    visited.add(current);
    current = parentById.get(current) ?? null;
  }

  return false;
}

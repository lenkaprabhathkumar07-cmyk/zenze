export type DepartmentGender = 'Mens' | 'Girls' | 'Kids';

/**
 * Canonical gender grouping for ZENZE storefront & backend queries.
 * - Mens: Menswear categories & garments
 * - Girls: Womens, Girls, Traditional (Bridal Lehengas), Special (Draped Saree Gowns)
 * - Kids: Kids categories
 */
export function resolveDepartmentGender(parentSection: string | null | undefined): DepartmentGender {
  const norm = String(parentSection || '').trim().toLowerCase();
  if (norm === 'mens' || norm === 'men' || norm === 'boy' || norm === 'boys') {
    return 'Mens';
  }
  if (norm === 'kids' || norm === 'kid') {
    return 'Kids';
  }
  return 'Girls';
}

export function isMensParentSection(parentSection: string | null | undefined): boolean {
  return resolveDepartmentGender(parentSection) === 'Mens';
}

export function isGirlsParentSection(parentSection: string | null | undefined): boolean {
  return resolveDepartmentGender(parentSection) === 'Girls';
}

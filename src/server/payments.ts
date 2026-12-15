export interface CodPaymentConfig {
  mode: 'cod';
  allowedMethods: ['cod'];
}

export function getCodPaymentConfig(): CodPaymentConfig {
  return {
    mode: 'cod',
    allowedMethods: ['cod'],
  };
}

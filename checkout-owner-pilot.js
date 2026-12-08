(() => {
  const params = new URLSearchParams(location.search);
  if (params.get('iyzico-pilot') !== '1' || params.get('pilot-sepet') !== '440' ||
      params.get('iyzico-test') === '1') return;

  const product = {
    type: 'zebra',
    quantity: 1,
    quote: {title: 'Bambu Bej Zebra Perde', unit_total: 240},
    productImage: '/bambu-bej-1.webp',
    options: {
      p_slug: 'bambu-bej-zebra-perde',
      p_width_cm: 100,
      p_height_cm: 120,
      p_kasa_tip: 'acik',
      p_kasa_renk: '',
      p_zincir: 'plastik',
      p_yon: 'sol',
      p_boru: 'standart',
      p_ayak: 'plastik',
    },
  };
  window.pkOwnerPilotCart = [product];
})();

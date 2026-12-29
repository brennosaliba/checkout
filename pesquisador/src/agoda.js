const { criar } = require('./generico');

module.exports = criar({
  nome: 'Agoda',
  chave: 'agoda',
  cartao: '[data-selenium="hotel-item"]',
  hrefHotel: /agoda\.[a-z.]+\/.+\/hotel\/.+\.html|\/hotel\/[^?]+\.html/,
  campoNome: ['hotel-name'],
  seletoresReview: ['[data-testid="review-comment"]', '[data-selenium="comment"]', '.Review-comment-bodyText'],
  seletoresEndereco: ['[data-selenium="hotel-address-map"]'],
  urlBusca: async (nav, p, cfg) => {
    const q = new URLSearchParams({
      textToSearch: p.cidade, checkIn: p.entrada, checkOut: p.saida, los: p.noites, rooms: p.quartos, adults: p.adultos, children: 0,
      priceCur: cfg.moeda, hotelAccom: 34, // 34 = hotel
      hotelStarRating: [1, 2, 3, 4, 5].filter((n) => n >= (p.estrelas ?? cfg.minEstrelas)).join(','),
    });
    return `${cfg.agodaUrl}/pt-br/search?${q}`;
  },
});

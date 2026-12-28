export const starTypes = {
  color: [
    0xffffff, // Pure white (young, hot stars)
    0xcacaff, // Blue-white (very hot stars)
    0xc0ffff, // Cyan-white (hot stars)
    0xcaffca, // Green-white (young stars)
    0xffffc0, // Yellow-white (medium temperature)
    0xffffc0, // Orange-white (cooler stars)
    0xffcaca, // Red-white (red giants)
    0xffc0ff, // Magenta-white (hot, young stars)
  ],
  temperature: [30000, 25000, 20000, 15000, 10000, 7500, 5000, 3500], // Temperature in Kelvin
  mass: [50, 25, 15, 10, 5, 3, 2, 1], // Mass in solar masses
  luminosity: [100000, 50000, 25000, 10000, 5000, 2500, 1000, 500], // Luminosity in solar luminosities
};

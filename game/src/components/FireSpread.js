// Four-neighbour wind, fuel and ignition model, adapted for an atomic simulation step.
const around = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];
export default class FireSpread {
  constructor(map, weather, random = Math.random) {
    this.map = map;
    this.weather = weather;
    this.random = random;
  }
  getNeighbors(x, y) {
    return around
      .map(([dx, dy]) => ({ x: x + dx, y: y + dy }))
      .filter(
        (p) =>
          p.x >= 0 && p.y >= 0 && p.x < this.map.width && p.y < this.map.height
      );
  }
  isTileDownwind(src, nbr) {
    const wind = this.weather.windDirection;
    return (
      (wind === 'N' && nbr.y < src.y) ||
      (wind === 'S' && nbr.y > src.y) ||
      (wind === 'E' && nbr.x > src.x) ||
      (wind === 'W' && nbr.x < src.x)
    );
  }
  simulateFireStep(intensity = 1) {
    const sources = this.map.grid
      .flat()
      .filter((tile) => tile.burnStatus === 'burning');
    for (const tile of sources) {
      for (const pos of this.getNeighbors(tile.x, tile.y)) {
        const next = this.map.grid[pos.y][pos.x];
        if (
          next.burnStatus !== 'unburned' ||
          !next.flammability ||
          next.terrain === 'fire-break'
        )
          continue;
        const base =
          (100 * next.flammability + this.weather.getWeatherInfluence()) *
          (next.terrain === 'tree' ? 0.9 : 1);
        const wind = this.isTileDownwind(tile, next)
          ? this.weather.windSpeed * 0.7
          : 0;
        const risk = { low: 0.5, medium: 1, high: 1.5 }[
          this.weather.getRiskCategory()
        ];
        const chance =
          (base * 0.25 + wind + (tile.terrain === 'tree' ? 30 : 0)) * risk;
        if (this.random() * 100 < chance * intensity) next.burnStatus = 'burning';
      }
      tile.fuel = Math.max(0, tile.fuel - 1);
      if (!tile.fuel) tile.burnStatus = 'burnt';
    }
  }
}

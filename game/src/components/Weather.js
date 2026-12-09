class Weather {
  constructor(
    temperature = 68,
    humidity = 70,
    windSpeed = 10,
    windDirection = 'N'
  ) {
    // Initialize weather conditions with defaults
    // (Fahrenheit for temperature, mph for wind speed)
    this.temperature = temperature;
    this.humidity = humidity;
    this.windSpeed = windSpeed;
    this.windDirection = windDirection;
    this.ageHours = 0;
  }

  getRiskCategory() {
    const score = this.getWeatherInfluence();
    if (score < 3) return 'low';
    if (score < 7) return 'medium';
    return 'high';
  }

  // Calculate the influence of weather on fire spread
  getWeatherInfluence(direction = null) {
    let influence = 0;

    // stronger temp effect
    influence += (this.temperature - 32) * 0.1;
    // gentler humidity dampening
    influence -= this.humidity * 0.02;
    // wind is now a major driver
    influence += this.windSpeed * 0.5;
    // baseline bump so medium is default
    influence += 1.5;

    // extra boost if neighbor is downwind
    if (direction && direction === this.windDirection) {
      influence += this.windSpeed * 0.7;
    }

    return parseFloat(influence.toFixed(2));
  }
}

export default Weather;

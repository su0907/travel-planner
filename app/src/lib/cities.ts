export type City = {
  name: string;
  country: string;
  /** require('...') 로 불러온 사진. 앱 안에서는 숫자 하나로 다뤄진다. */
  image: number;
  latitude: number;
  longitude: number;
};

/** 홈에 보여 주는 여행지. 카드를 누르면 새 여행의 목적지가 미리 채워진다. */
export const CITIES: City[] = [
  {
    name: '오키나와',
    country: '일본',
    image: require('../assets/cities/okinawa.jpg'),
    latitude: 26.4,
    longitude: 127.8,
  },
  {
    name: '도쿄',
    country: '일본',
    image: require('../assets/cities/tokyo.jpg'),
    latitude: 35.68,
    longitude: 139.76,
  },
  {
    name: '오사카',
    country: '일본',
    image: require('../assets/cities/osaka.jpg'),
    latitude: 34.69,
    longitude: 135.5,
  },
  {
    name: '후쿠오카',
    country: '일본',
    image: require('../assets/cities/fukuoka.jpg'),
    latitude: 33.59,
    longitude: 130.4,
  },
  {
    name: '방콕',
    country: '태국',
    image: require('../assets/cities/bangkok.jpg'),
    latitude: 13.75,
    longitude: 100.5,
  },
];

export function cityByName(name: string | null): City | undefined {
  if (!name) return undefined;
  return CITIES.find((c) => c.name === name.trim());
}

/** 지도를 처음 열 때 보여 줄 범위. 목적지가 목록에 없으면 오키나와 전체를 보여 준다. */
export function regionFor(destination: string | null) {
  const city = cityByName(destination);
  if (!city) {
    return { latitude: 26.4, longitude: 127.8, latitudeDelta: 0.8, longitudeDelta: 0.8 };
  }
  const delta = city.name === '오키나와' ? 0.8 : 0.3;
  return {
    latitude: city.latitude,
    longitude: city.longitude,
    latitudeDelta: delta,
    longitudeDelta: delta,
  };
}
import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import React from 'react';
import { useColors } from '@/hooks/theme';

/** iOS 는 SF Symbols, 안드로이드는 SF Symbols 가 없어서 같은 뜻의 Ionicons 로 보여 준다. */
function TabIcon({
  sf,
  ion,
  color,
  size,
}: {
  sf: 'house.fill' | 'suitcase.fill' | 'person.fill';
  ion: 'home' | 'briefcase' | 'person';
  color: string;
  size: number;
}) {
  return (
    <SymbolView
      name={sf}
      tintColor={color}
      size={size}
      fallback={<Ionicons name={ion} size={size} color={color} />}
    />
  );
}

export default function TabsLayout() {
  const c = useColors();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.faint,
        tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.border },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: '홈',
          tabBarIcon: ({ color, size }) => (
            <TabIcon sf="house.fill" ion="home" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="trips"
        options={{
          title: '내 여행',
          tabBarIcon: ({ color, size }) => (
            <TabIcon sf="suitcase.fill" ion="briefcase" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="me"
        options={{
          title: '마이',
          tabBarIcon: ({ color, size }) => (
            <TabIcon sf="person.fill" ion="person" color={color} size={size} />
          ),
        }}
      />
    </Tabs>
  );
}

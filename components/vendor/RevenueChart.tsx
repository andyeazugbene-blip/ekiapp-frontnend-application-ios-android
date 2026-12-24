import React, { useEffect, useRef } from "react";
import { View, Text, Animated } from "react-native";
import { formatMoney } from "../../utils/currency";

export interface RevenueDataPoint {
  day: string;
  amount: number;
}

interface RevenueChartProps {
  data: RevenueDataPoint[];
  currency: string;
}

const BAR_HEIGHT = 100;

export function RevenueChart({
  data,
  currency,
}: RevenueChartProps) {
  const maxAmount = Math.max(...data.map((d) => d.amount), 1);
  const total = data.reduce((acc, d) => acc + d.amount, 0);
  const todayIdx = data.length - 1;

  const animValues = useRef(data.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    Animated.stagger(
      55,
      animValues.map((anim, i) =>
        Animated.spring(anim, {
          toValue: (data[i].amount / maxAmount) * BAR_HEIGHT,
          tension: 80,
          friction: 10,
          useNativeDriver: false,
        })
      )
    ).start();
  }, []);

  return (
    <View>
      {/* Summary row */}
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "flex-end",
          marginBottom: 20,
        }}
      >
        <View>
          <Text style={{ fontSize: 13, color: "#5F6B66", fontFamily: "Outfit-Medium" }}>Paid in the last 7 days</Text>
          <Text style={{ fontSize: 26, fontFamily: "Manrope-Bold", color: "#1F2A26", marginTop: 2 }}>
            {formatMoney(total, currency)}
          </Text>
        </View>
      </View>

      {/* Bars */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "flex-end",
          height: BAR_HEIGHT,
          gap: 6,
        }}
      >
        {data.map((point, i) => {
          const isHighest = point.amount === maxAmount;
          return (
            <View
              key={point.day}
              style={{ flex: 1, alignItems: "center", height: BAR_HEIGHT }}
            >
              <View style={{ flex: 1, justifyContent: "flex-end", width: "100%" }}>
                <Animated.View
                  style={{
                    width: "100%",
                    height: animValues[i],
                    backgroundColor: isHighest ? "#076B51" : i === todayIdx ? "#3F967C" : "#E7F4EE",
                    borderRadius: 6,
                  }}
                />
              </View>
              <Text
                style={{
                  fontSize: 12,
                  color: isHighest ? "#076B51" : "#5F6B66",
                  marginTop: 5,
                  fontFamily: "Manrope-Bold",
                }}
              >
                {point.day}
              </Text>
            </View>
          );
        })}
      </View>

      {/* Amount labels (top 3) */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 10, gap: 8 }}>
        {[...data]
          .filter((p) => p.amount > 0)
          .sort((a, b) => b.amount - a.amount)
          .slice(0, 3)
          .map((p) => (
            <View
              key={p.day}
              style={{
                flexDirection: "row",
                alignItems: "center",
                backgroundColor: "#F1F4F2",
                borderRadius: 8,
                paddingHorizontal: 8,
                paddingVertical: 4,
              }}
            >
              <Text style={{ fontSize: 12, fontFamily: "Outfit-Regular", color: "#5F6B66" }}>{p.day}</Text>
              <Text style={{ fontSize: 12, fontFamily: "Manrope-Bold", color: "#1F2A26", marginLeft: 4 }}>
                {formatMoney(p.amount, currency)}
              </Text>
            </View>
          ))}
      </View>
    </View>
  );
}

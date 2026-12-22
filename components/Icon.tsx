import React from "react";
import Svg, { G, Path } from "react-native-svg";
import { ICON_PATHS } from "./iconPaths";

export type IconName = keyof typeof ICON_PATHS;

type IconProps = {
  name: string;
  size?: number;
  color?: string;
  style?: any;
};

export function Icon({ name, size = 24, color = "#000", style }: IconProps) {
  const d = ICON_PATHS[name];
  if (!d) return null;
  return (
    <Svg width={size} height={size} viewBox="0 0 512 512" style={style}>
      <G transform="translate(0, 512) scale(1, -1)">
        <Path d={d} fill={color} />
      </G>
    </Svg>
  );
}

export default Icon;
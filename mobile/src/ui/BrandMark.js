import React from 'react'
import Svg, { Defs, ClipPath, Rect, G } from 'react-native-svg'

/** The app mark: the month's money strip with a "today" tick (same drawing as the app icon and the website). */
export default function BrandMark({ size = 32 }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024" aria-hidden accessible={false}>
      <Defs>
        <ClipPath id="brandmark-pill">
          <Rect x="162" y="472" width="700" height="150" rx="75" />
        </ClipPath>
      </Defs>
      <Rect width="1024" height="1024" rx="232" fill="#172026" />
      <Rect x="162" y="472" width="700" height="150" rx="75" fill="#2B3631" />
      <G clipPath="url(#brandmark-pill)">
        <Rect x="162" y="472" width="198" height="150" fill="#EA620C" />
        <Rect x="372" y="472" width="107" height="150" fill="#5E9A35" />
        <Rect x="491" y="472" width="65" height="150" fill="#2D7FB8" />
      </G>
      <Rect x="613" y="362" width="22" height="300" rx="11" fill="#F4F5F2" />
    </Svg>
  )
}

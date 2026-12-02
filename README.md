# Symrox

A browser-based race planner for CENTR HYROX Anaheim, December 3–6, 2026, at the Anaheim Convention Center. The simulator models the standard Singles and Doubles route.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. Use `npm test` to check the simulation and `npm run build` to generate the static app in `dist/`.

- Edit **Average run** or **Average Roxzone** to set one pace for the whole category. Editing individual legs recalculates that category’s distance-weighted average. Set workout times separately. The app saves your plan in your browser.
- Use **Share plan** to copy a compact link. Shared links open as editable copies, and edits update the link in the address bar. **My plan** returns to your saved plan.
- Station markers fill clockwise as you work through each station. Completed markers stay yellow until you rewind or reset.
- Play at 16× or 32×. Drag the timeline or select a split or station to jump to it.
- Drag the 3D course to rotate it and scroll to zoom. Choose **Top** for a locked overhead view. On phones, the course opens from above with the pace plan expanded. **View options** shows label and reset controls.
- The **Venue map** shows a live schematic drawn from the simulator’s course data. **Official PDF** opens HYROX’s published venue map.
- Pace settings from a saved 2025 plan carry forward the first time you open the 2026 edition. Distance overrides are saved per edition.

## GitHub Pages

In the repository’s **Settings → Pages**, select **GitHub Actions** as the source. The Pages workflow tests, builds and publishes the static `dist/` directory on pushes to `main`. It sets Vite’s base path from the Pages configuration, so project and root URLs both resolve the assets. You can also run the workflow from the **Actions** tab.

## Distances

**Course distances** lists the approach and full loops for each run, each modeled Roxzone leg, and the official workout workloads. The live race view shows the next relevant gate sighting.

| Run | Entry |
| --- | --- |
| 1 | Third sighting of IN |
| 2–7 | Second sighting of IN |
| 8 | Second sighting of WALL BALL IN |

The approach from START or OUT counts as the first sighting. Each later sighting adds one full perimeter loop. Follow the signs and marshals on race day.

Symrox scales the traced running centerline to the nominal **8 km** across eight runs. It uses the same scale to estimate Roxzone travel and the finish chute, which have separate pace settings. Hybrid Race Data’s independent **~520 m** loop estimate uses 1 km for each of runs 2–7 as its calibration. Anaheim-specific lap, run, and Roxzone lengths are map-based estimates. Station equipment and working lanes are illustrative.

For an exact survey, use the organizer’s final course plan with timing-mat positions, or measure the marked centerline and individual transfers with a calibrated wheel. Enter a measured full lap to recalibrate the model or override individual sections in **Course distances**.

- [Official Anaheim gate instructions](https://hyroxus.com/event/centr-hyrox-anaheim-26-27/#:~:text=Laps%20to%20run)
- [Official 2026 Anaheim venue map](https://hyrox.com/wp-content/uploads/2026/11/HYROX_Anaheim_VenueMap_PRINT_79x73-2.pdf)
- [Season 26/27 Doubles rulebook](https://maintain.hyrox.com/rulebooks/HYROX_RulebookDoubles_EN.pdf#page=24)
- [Hybrid Race Data’s independent estimate](https://hybridracedata.com/course/anaheim-2026)

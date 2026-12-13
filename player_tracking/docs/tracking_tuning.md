# AFL Player Tracking — Tracker Evaluation and Tuning

## 1. Purpose

This investigation evaluates ByteTrack settings for AFL broadcast footage, with the aim of reducing track fragmentation and improving player tracking through overlaps and camera changes.

Two baseline matches were used:

- Essendon vs Hawthorn
- St Kilda vs North Melbourne

The investigation tested detector confidence, track buffer, match threshold and new track threshold. A combined configuration was then evaluated on both matches.

## 2. Evaluation methodology

The same two baseline videos and tracking pipeline were used throughout the experiments.

- Detector confidence was supplied through the `--conf` argument.
- Tracker parameters were supplied through custom ByteTrack YAML configurations.
- Tracking outputs were analysed using `evaluation/analyze_tracking.py`.
- Reports included detections, unique track IDs, short-lived tracks, mean confidence and sudden count-change events.
- Generated videos were visually inspected around known player crossings, overlaps and camera changes.

At 25 FPS, the tested track buffers represent approximately:
| Buffer | Approximate duration |
|---|---:|
| 50 | 2 seconds |
| 75 | 3 seconds |
| 125 | 5 seconds |

### Metric limitations

Unique track IDs, tracks per minute and short-lived tracks are fragmentation indicators. They are not direct measurements of identity switches.

Sudden count-change events can also be caused by camera cuts, replays and changes in the number of visible players.

The suspected re-association metric checks class changes after tracking gaps. A result of zero does not prove that player identities remained correct.

## 3. Confidence threshold experiment

The original baseline used confidence 0.3. A second experiment used confidence 0.1, with the original tracker YAML settings unchanged.
| Metric | Essendon 0.3 | Essendon 0.1 | St Kilda 0.3 | St Kilda 0.1 |
|---|---:|---:|---:|---:|
| Detections | 5,805 | 6,159 | 15,283 | 16,182 |
| Unique IDs | 155 | 154 | 184 | 190 |
| Short-lived tracks | 43.2% | 41.6% | 25.5% | 25.3% |
| Mean confidence | 0.514 | 0.495 | 0.523 | 0.504 |
| Sudden count changes | 6 | 7 | 9 | 9 |

Confidence 0.1 produced more detections and only marginal changes in fragmentation indicators.

Visual inspection showed that the known ID switches and disappearing boxes remained.

**Decision:** Use 0.1 as the candidate confidence for subsequent tracker experiments, but do not treat the confidence change as a solution to ID switches.

## 4. Track buffer experiment

The buffer was tested at 50, 75 and 125, with confidence 0.1 and the other original tracker parameters unchanged.
| Metric | Match | Buffer 50 | Buffer 75 | Buffer 125 |
|---|---|---:|---:|---:|
| Unique IDs | Essendon | 156 | 154 | 150 |
| Short-lived tracks | Essendon | 44.2% | 41.6% | 40.0% |
| Unique IDs | St Kilda | 191 | 190 | 187 |
| Short-lived tracks | St Kilda | 25.1% | 25.3% | 25.1% |
| Sudden count changes | Essendon | 8 | 7 | 7 |
| Sudden count changes | St Kilda | 9 | 9 | 9 |

Buffer 50 performed worse on Essendon. Buffer 125 produced the lowest unique ID counts and slightly better fragmentation indicators across both matches.

**Decision:** Select 125 as the candidate buffer setting.

## 5. Match threshold experiment

The match threshold was tested at 0.8, 0.9 and 0.95, with confidence 0.1 and buffer 75.
| Metric | Match | 0.8 | 0.9 | 0.95 |
|---|---|---:|---:|---:|
| Unique IDs | Essendon | 186 | 154 | 132 |
| Short-lived tracks | Essendon | 54.3% | 41.6% | 34.8% |
| Unique IDs | St Kilda | 229 | 190 | 164 |
| Short-lived tracks | St Kilda | 34.9% | 25.3% | 21.9% |
| Sudden count changes | Essendon | 6 | 7 | 5 |
| Sudden count changes | St Kilda | 9 | 9 | 8 |

Match threshold 0.8 increased fragmentation. Threshold 0.95 produced the best numerical fragmentation indicators of the three tested settings.

**Decision:** Select 0.95 as the candidate match threshold. Visual validation remains necessary because lower fragmentation does not guarantee correct identity associations.

## 6. New track threshold experiment

The new track threshold was tested at 0.45, 0.5 and 0.6, with confidence 0.1, buffer 75 and match threshold 0.9.

### Essendon vs Hawthorn
| Metric | 0.45 | 0.5 | 0.6 |
|---|---:|---:|---:|
| Detections | 6,159 | 5,884 | 4,106 |
| Unique IDs | 154 | 143 | 88 |
| Short-lived tracks | 41.6% | 42.0% | 40.9% |
| Mean confidence | 0.495 | 0.501 | 0.512 |
| Sudden count changes | 7 | 5 | 1 |

### St Kilda vs North Melbourne
| Metric | 0.45 | 0.5 | 0.6 |
|---|---:|---:|---:|
| Detections | 16,182 | 15,620 | 11,462 |
| Unique IDs | 190 | 174 | 117 |
| Short-lived tracks | 25.3% | 24.7% | 22.2% |
| Mean confidence | 0.504 | 0.508 | 0.539 |
| Sudden count changes | 9 | 9 | 6 |

The St Kilda 0.6 report analysed 00:00:07–00:00:59 rather than the full minute. Its results therefore cannot be compared directly with the full-duration reports.

Threshold 0.6 substantially reduced detections. Its lower track counts could reflect suppressed player detections rather than genuinely better tracking.

Threshold 0.5 offered a more balanced candidate, although the short-lived track percentage increased slightly on Essendon.

**Decision:** Select 0.5 for the combined candidate, subject to validation.

## 7. Combined configuration experiment

The strongest candidate settings from the individual experiments were combined and tested on both baseline videos.

The combined configuration was:
| Setting | Value |
|---|---:|
| Detector confidence (`--conf`) | 0.1 |
| `track_high_thresh` | 0.4 |
| `track_low_thresh` | 0.1 |
| `new_track_thresh` | 0.5 |
| `track_buffer` | 125 |
| `match_thresh` | 0.95 |
| `fuse_score` | true |

### Combined results
| Metric | Essendon | St Kilda |
|---|---:|---:|
| Detections | 6,192 | 15,831 |
| Unique IDs | 129 | 150 |
| Short-lived tracks | 37.2% | 20.0% |
| Mean confidence | 0.499 | 0.503 |
| Sudden count changes | 5 | 7 |
| Suspected re-associations | 0 | 0 |

These results are promising. The combined candidate produced fewer unique IDs and fewer short-lived tracks than the original baseline reports.

However, the combined test changed multiple parameters at once. Its improvement cannot be attributed to any one parameter independently.

## 8. Visual validation

The generated tracking videos were inspected around known problem areas.

### Essendon vs Hawthorn

- Around 29–30 seconds, a brief distant full-field camera angle caused additional short-lived tracks. This appears to be associated with the camera change rather than necessarily being a tracker failure.
- Around 14–18 seconds, player boxes still occasionally disappeared during overlaps, although this was not extreme.

### St Kilda vs North Melbourne

- Around 10–12 seconds, player identity switches remained visible during player crossings.
- Around 14–18 seconds, identity switches also remained during crossings.
- Around 48–51 seconds, the footage showed a wide full-field view in which most visible players were successfully tracked.

The visual inspection confirms that the combined configuration improves some tracking indicators but does not eliminate the known identity-switch and missing-box problems.

## 9. Final ByteTrack configuration

The configuration below contains the selected ByteTrack tracker parameters. The --conf 0.1 value is used to reproduce the tuning experiments. Player Service production continues to use a confidence threshold of 0.3, as configured in player_service/config.py.

The selected configuration is stored in:

`analysis_pipeline/configs/afl_broadcast_bytetrack.yaml`

```yaml
tracker_type: bytetrack
track_high_thresh: 0.4
track_low_thresh: 0.1
new_track_thresh: 0.5
track_buffer: 125
match_thresh: 0.95
fuse_score: true
```

To run the tracker with this configuration:

```bash
python analysis_pipeline/detect_and_track.py path/to/video.mp4 \
  --tracker analysis_pipeline/configs/afl_broadcast_bytetrack.yaml \
  --conf 0.1
```


## 10. BoT-SORT evaluation

BoT-SORT was evaluated using the same two baseline matches and the selected ByteTrack thresholds. The experiments compared global motion compensation (GMC) methods and ReID.

### 10.1 Configurations tested

All experiments used confidence `0.1` and the following thresholds:

- `track_high_thresh: 0.4`
- `track_low_thresh: 0.1`
- `new_track_thresh: 0.5`
- `track_buffer: 125`
- `match_thresh: 0.95`
- `fuse_score: true`

Three BoT-SORT configurations were tested:

1. `sparseOptFlow`, ReID disabled.
2. `orb`, ReID disabled.
3. `sparseOptFlow`, ReID enabled with `model: auto`.

### 10.2 Runtime results
| Configuration | Essendon vs Hawthorn | St Kilda vs North Melbourne |
| --- | ---: | ---: |
| sparseOptFlow, ReID off | 1:27.88 | 1:24.94 |
| ORB, ReID off | 1:56.73 | 1:57.30 |
| sparseOptFlow, ReID on | 1:28.03 | 1:29.53 |

SparseOptFlow was considerably faster than ORB in both matches. Enabling ReID added very little runtime in Essendon and approximately 4.6 seconds in St Kilda compared with sparseOptFlow without ReID.

### 10.3 Tracking results

#### Essendon vs Hawthorn
| Metric | ByteTrack | sparseOptFlow, ReID off | ORB, ReID off | sparseOptFlow, ReID on |
| --- | ---: | ---: | ---: | ---: |
| Detections | 6,192 | 6,634 | 6,615 | 6,593 |
| Unique track IDs | 129 | 132 | 136 | 135 |
| Short-lived tracks | 37.2% | 34.1% | 35.3% | 34.8% |
| Mean confidence | 0.499 | 0.493 | 0.494 | 0.494 |
| Sudden count changes | 5 | 5 | 6 | 5 |

SparseOptFlow without ReID produced the lowest short-lived track rate among the BoT-SORT configurations. ORB produced more unique IDs and a higher short-lived track rate than sparseOptFlow. Enabling ReID provided a small improvement over ByteTrack in short-lived track rate, but did not reduce the number of unique IDs.

#### St Kilda vs North Melbourne
| Metric | ByteTrack | sparseOptFlow, ReID off | ORB, ReID off | sparseOptFlow, ReID on |
| --- | ---: | ---: | ---: | ---: |
| Detections | 15,831 | 15,835 | 16,019 | 15,828 |
| Unique track IDs | 150 | 146 | 139 | 148 |
| Short-lived tracks | 20.0% | 15.8% | 14.4% | 16.2% |
| Mean confidence | 0.503 | 0.505 | 0.504 | 0.505 |
| Sudden count changes | 7 | 7 | 6 | 7 |

ORB produced the lowest short-lived track rate and fewest unique IDs in this match, but took considerably longer to run. SparseOptFlow without ReID also improved the short-lived track rate compared with ByteTrack.

These metrics are fragmentation indicators, not ground-truth ID-switch measurements. Lower track counts or short-lived track rates do not independently prove that player identities are correct.

### 10.4 Visual validation

#### Essendon vs Hawthorn

- Around 29 seconds, the footage changes to a distant, wide-angle view. Most players receive track IDs, but some do not.
- Visual comparison of sparseOptFlow with and without ReID showed very similar results in this section.
- ReID did not produce an obvious improvement in player ID assignment during this camera transition.

#### St Kilda vs North Melbourne

- Around 17–18 seconds, the footage changes to a new camera angle. Many players are not immediately assigned IDs.
- Some players receive IDs after a delay, while others subsequently lose their tracking highlights.
- The ReID and non-ReID versions looked very similar. Visual inspection suggested that sparseOptFlow without ReID retained a few more player IDs in this section.

### 10.5 BoT-SORT conclusion

No single GMC configuration produced the best numerical results across both matches. ORB performed better on some St Kilda fragmentation indicators, while sparseOptFlow was substantially faster and performed well across both matches.

ReID slightly improved short-lived track rates compared with ByteTrack in both matches, but visual inspection did not demonstrate a consistent improvement over BoT-SORT without ReID.

**Provisional selection:** BoT-SORT with `gmc_method: sparseOptFlow` and `with_reid: false`.

This is the preferred configuration for further testing because of its runtime and balanced results across the two matches. Camera transitions, delayed ID assignment, missing tracking highlights and possible identity switches remain unresolved and require further investigation.

The selected BoT-SORT configuration is stored in:

`analysis_pipeline/configs/afl_broadcast_botsort.yaml`

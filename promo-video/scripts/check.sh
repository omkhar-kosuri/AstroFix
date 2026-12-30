# render check frames for every scene in parallel
S=${1:-0.4}; B=${2:-0}; O=${3:-out/chk}; F=${4:-0.7}
rm -rf $O; for g in "intro brand steel sand" "robosand redbricks cementbricks metal10" "metal20 metal40 tractor" "tipper lorry recap contact"; do a=""; for i in $g; do a="$a $i@$F"; done; node scripts/stills.mjs $O $S $B 1 $a > out/log-${g%% *}.txt 2>&1 & done; wait; grep -hi error out/log-*.txt | head

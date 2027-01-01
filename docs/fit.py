"""Reproduce Cauchy fits and independently compare supplier Sellmeier data."""
import numpy as np

# r C C' He-Ne D d e F F' g h i
for name, nm, indices, b, c in [
    ('H-K9L', [706.52,656.27,643.85,632.8,589.29,587.56,546.07,486.13,479.99,435.83,404.66,365.01],
     [1.512901,1.514326,1.514723,1.515092,1.516728,1.516800,1.518721,1.522376,1.522830,1.526690,1.530251,1.536288],
     [.614555251,.656775017,1.02699346], [.0145987884,.00287769588,107.653051]),
    ('F2', [706.5,656.3,643.8,632.8,589.3,587.6,546.1,486.1,480.,435.8,404.7,365.],
     [1.61227,1.61503,1.61582,1.61656,1.61989,1.62004,1.62408,1.63208,1.63310,1.64202,1.65064,1.66623],
     [1.345333590,.209073176,.937357162], [.009977439,.0470450767,111.886764])
]:
    x = (1000/np.array(nm))**2
    train = np.delete(np.arange(len(x)), [1,7,9])
    abc = np.polynomial.polynomial.polyfit(x[train], np.array(indices)[train], 2)
    predict = lambda t: np.polynomial.polynomial.polyval(t, abc)
    s = (np.arange(380,701)/1000)**2
    ref = np.sqrt(1+sum(k*s/(s-l) for k,l in zip(b,c)))
    print(name, abc.tolist(), 'line errors', predict(x)-indices, '380', ref[0], predict(1/s[0]), 'max grid error', max(abs(ref-predict(1/s))))

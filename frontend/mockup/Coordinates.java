import org.locationtech.proj4j.*;
import java.io.*;
class Coordinates {
 public static void main(String[] args) throws Exception {
 var f=new CRSFactory();
 var t=new CoordinateTransformFactory().createTransform(f.createFromParameters("local","+proj=tmerc +lat_0=38 +lon_0=127.002890277778 +k=1 +x_0=200000 +y_0=500000 +ellps=bessel +towgs84=-114.61998513899744,475.96296987030655,675.0183286857791,1.162,-2.347,-1.592,6.342 +units=m +no_defs"),f.createFromParameters("geo","+proj=longlat +datum=WGS84 +no_defs"));
 var in=new BufferedReader(new InputStreamReader(System.in));
 for(String line;(line=in.readLine())!=null;){
 var v=line.split(" ");
 var p=t.transform(new ProjCoordinate(Double.parseDouble(v[0]),Double.parseDouble(v[1])),new ProjCoordinate());
 System.out.println(p.x+" "+p.y);
 }
 }
}

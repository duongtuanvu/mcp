package io.linhsumi.studytv;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import org.json.JSONObject;

public final class QuestionBank {
  public static final String[] SUBJECTS = {"Toán", "Tiếng Anh", "Toán tiếng Anh", "Tiếng Việt"};
  private static final List<Question> ALL = create();

  public static final class Question {
    // Bank IDs exceed Integer.MAX_VALUE; these are not per-attempt Gateway UUIDs.
    final long id;
    public final int subject;
    public final String text;
    public final String[] options;
    public final int correct;
    public final String explanation;
    public final JSONObject visual;
    public final String spoken, fallback;
    Question(int subject, String text, String[] options, int correct, String explanation) {
      this(0L,subject,text,options,correct,explanation,null,"",text);
    }
    Question(long id,int subject, String text, String[] options, int correct, String explanation,
        JSONObject visual,String spoken,String fallback) {
      this.id=id;
      this.subject=subject; this.text=text; this.options=options; this.correct=correct; this.explanation=explanation;
      this.visual=visual; this.spoken=spoken; this.fallback=fallback;
    }

    // Shuffle a copy and follow the correct position, not the rendered text.
    Question shuffled(Random random) {
      String[] shuffled=options.clone();
      int answer=correct;
      for(int i=shuffled.length-1;i>0;i--){
        int j=random.nextInt(i+1);
        String temp=shuffled[i];shuffled[i]=shuffled[j];shuffled[j]=temp;
        if(answer==i)answer=j;
        else if(answer==j)answer=i;
      }
      return new Question(id,subject,text,shuffled,answer,explanation,visual,spoken,fallback);
    }
  }

  private static List<Question> create() {
    ArrayList<Question> data = new ArrayList<>();
    data.add(new Question(0, "2 × 3 bằng bao nhiêu?", new String[]{"6", "8", "4", "11"}, 0, "2 × 3 = 6."));
    data.add(new Question(0, "2 × 5 bằng bao nhiêu?", new String[]{"10", "12", "8", "15"}, 0, "2 × 5 = 10."));
    data.add(new Question(0, "2 × 7 bằng bao nhiêu?", new String[]{"14", "16", "12", "19"}, 0, "2 × 7 = 14."));
    data.add(new Question(0, "3 × 3 bằng bao nhiêu?", new String[]{"9", "11", "7", "14"}, 0, "3 × 3 = 9."));
    data.add(new Question(0, "3 × 5 bằng bao nhiêu?", new String[]{"15", "17", "13", "20"}, 0, "3 × 5 = 15."));
    data.add(new Question(0, "3 × 7 bằng bao nhiêu?", new String[]{"21", "23", "19", "26"}, 0, "3 × 7 = 21."));
    data.add(new Question(0, "4 × 3 bằng bao nhiêu?", new String[]{"12", "14", "10", "17"}, 0, "4 × 3 = 12."));
    data.add(new Question(0, "4 × 5 bằng bao nhiêu?", new String[]{"20", "22", "18", "25"}, 0, "4 × 5 = 20."));
    data.add(new Question(0, "4 × 7 bằng bao nhiêu?", new String[]{"28", "30", "26", "33"}, 0, "4 × 7 = 28."));
    data.add(new Question(0, "5 × 3 bằng bao nhiêu?", new String[]{"15", "17", "13", "20"}, 0, "5 × 3 = 15."));
    data.add(new Question(0, "5 × 5 bằng bao nhiêu?", new String[]{"25", "27", "23", "30"}, 0, "5 × 5 = 25."));
    data.add(new Question(0, "5 × 7 bằng bao nhiêu?", new String[]{"35", "37", "33", "40"}, 0, "5 × 7 = 35."));
    data.add(new Question(0, "6 × 3 bằng bao nhiêu?", new String[]{"18", "20", "16", "23"}, 0, "6 × 3 = 18."));
    data.add(new Question(0, "6 × 5 bằng bao nhiêu?", new String[]{"30", "32", "28", "35"}, 0, "6 × 5 = 30."));
    data.add(new Question(0, "6 × 7 bằng bao nhiêu?", new String[]{"42", "44", "40", "47"}, 0, "6 × 7 = 42."));
    data.add(new Question(0, "7 × 3 bằng bao nhiêu?", new String[]{"21", "23", "19", "26"}, 0, "7 × 3 = 21."));
    data.add(new Question(0, "7 × 5 bằng bao nhiêu?", new String[]{"35", "37", "33", "40"}, 0, "7 × 5 = 35."));
    data.add(new Question(0, "7 × 7 bằng bao nhiêu?", new String[]{"49", "51", "47", "54"}, 0, "7 × 7 = 49."));
    data.add(new Question(0, "8 × 3 bằng bao nhiêu?", new String[]{"24", "26", "22", "29"}, 0, "8 × 3 = 24."));
    data.add(new Question(0, "8 × 5 bằng bao nhiêu?", new String[]{"40", "42", "38", "45"}, 0, "8 × 5 = 40."));
    data.add(new Question(0, "8 × 7 bằng bao nhiêu?", new String[]{"56", "58", "54", "61"}, 0, "8 × 7 = 56."));
    data.add(new Question(0, "9 × 3 bằng bao nhiêu?", new String[]{"27", "29", "25", "32"}, 0, "9 × 3 = 27."));
    data.add(new Question(0, "9 × 5 bằng bao nhiêu?", new String[]{"45", "47", "43", "50"}, 0, "9 × 5 = 45."));
    data.add(new Question(0, "9 × 7 bằng bao nhiêu?", new String[]{"63", "65", "61", "68"}, 0, "9 × 7 = 63."));
    data.add(new Question(0, "12 : 3 bằng bao nhiêu?", new String[]{"4", "6", "2", "9"}, 0, "12 : 3 = 4."));
    data.add(new Question(0, "18 : 3 bằng bao nhiêu?", new String[]{"6", "8", "4", "11"}, 0, "18 : 3 = 6."));
    data.add(new Question(0, "24 : 3 bằng bao nhiêu?", new String[]{"8", "10", "6", "13"}, 0, "24 : 3 = 8."));
    data.add(new Question(0, "16 : 4 bằng bao nhiêu?", new String[]{"4", "6", "2", "9"}, 0, "16 : 4 = 4."));
    data.add(new Question(0, "24 : 4 bằng bao nhiêu?", new String[]{"6", "8", "4", "11"}, 0, "24 : 4 = 6."));
    data.add(new Question(0, "32 : 4 bằng bao nhiêu?", new String[]{"8", "10", "6", "13"}, 0, "32 : 4 = 8."));
    data.add(new Question(0, "20 : 5 bằng bao nhiêu?", new String[]{"4", "6", "2", "9"}, 0, "20 : 5 = 4."));
    data.add(new Question(0, "30 : 5 bằng bao nhiêu?", new String[]{"6", "8", "4", "11"}, 0, "30 : 5 = 6."));
    data.add(new Question(0, "40 : 5 bằng bao nhiêu?", new String[]{"8", "10", "6", "13"}, 0, "40 : 5 = 8."));
    data.add(new Question(0, "24 : 6 bằng bao nhiêu?", new String[]{"4", "6", "2", "9"}, 0, "24 : 6 = 4."));
    data.add(new Question(0, "36 : 6 bằng bao nhiêu?", new String[]{"6", "8", "4", "11"}, 0, "36 : 6 = 6."));
    data.add(new Question(0, "48 : 6 bằng bao nhiêu?", new String[]{"8", "10", "6", "13"}, 0, "48 : 6 = 8."));
    data.add(new Question(0, "28 : 7 bằng bao nhiêu?", new String[]{"4", "6", "2", "9"}, 0, "28 : 7 = 4."));
    data.add(new Question(0, "42 : 7 bằng bao nhiêu?", new String[]{"6", "8", "4", "11"}, 0, "42 : 7 = 6."));
    data.add(new Question(0, "56 : 7 bằng bao nhiêu?", new String[]{"8", "10", "6", "13"}, 0, "56 : 7 = 8."));
    data.add(new Question(0, "32 : 8 bằng bao nhiêu?", new String[]{"4", "6", "2", "9"}, 0, "32 : 8 = 4."));
    data.add(new Question(0, "48 : 8 bằng bao nhiêu?", new String[]{"6", "8", "4", "11"}, 0, "48 : 8 = 6."));
    data.add(new Question(0, "64 : 8 bằng bao nhiêu?", new String[]{"8", "10", "6", "13"}, 0, "64 : 8 = 8."));
    data.add(new Question(0, "36 : 9 bằng bao nhiêu?", new String[]{"4", "6", "2", "9"}, 0, "36 : 9 = 4."));
    data.add(new Question(0, "54 : 9 bằng bao nhiêu?", new String[]{"6", "8", "4", "11"}, 0, "54 : 9 = 6."));
    data.add(new Question(0, "72 : 9 bằng bao nhiêu?", new String[]{"8", "10", "6", "13"}, 0, "72 : 9 = 8."));
    data.add(new Question(0, "128 + 34 bằng bao nhiêu?", new String[]{"162", "164", "160", "167"}, 0, "128 + 34 = 162."));
    data.add(new Question(0, "400 − 120 bằng bao nhiêu?", new String[]{"280", "282", "278", "285"}, 0, "400 − 120 = 280."));
    data.add(new Question(0, "147 + 41 bằng bao nhiêu?", new String[]{"188", "190", "186", "193"}, 0, "147 + 41 = 188."));
    data.add(new Question(0, "411 − 125 bằng bao nhiêu?", new String[]{"286", "288", "284", "291"}, 0, "411 − 125 = 286."));
    data.add(new Question(0, "166 + 48 bằng bao nhiêu?", new String[]{"214", "216", "212", "219"}, 0, "166 + 48 = 214."));
    data.add(new Question(0, "422 − 130 bằng bao nhiêu?", new String[]{"292", "294", "290", "297"}, 0, "422 − 130 = 292."));
    data.add(new Question(0, "185 + 55 bằng bao nhiêu?", new String[]{"240", "242", "238", "245"}, 0, "185 + 55 = 240."));
    data.add(new Question(0, "433 − 135 bằng bao nhiêu?", new String[]{"298", "300", "296", "303"}, 0, "433 − 135 = 298."));
    data.add(new Question(0, "204 + 62 bằng bao nhiêu?", new String[]{"266", "268", "264", "271"}, 0, "204 + 62 = 266."));
    data.add(new Question(0, "444 − 140 bằng bao nhiêu?", new String[]{"304", "306", "302", "309"}, 0, "444 − 140 = 304."));
    data.add(new Question(0, "223 + 69 bằng bao nhiêu?", new String[]{"292", "294", "290", "297"}, 0, "223 + 69 = 292."));
    data.add(new Question(0, "455 − 145 bằng bao nhiêu?", new String[]{"310", "312", "308", "315"}, 0, "455 − 145 = 310."));
    data.add(new Question(0, "242 + 76 bằng bao nhiêu?", new String[]{"318", "320", "316", "323"}, 0, "242 + 76 = 318."));
    data.add(new Question(0, "466 − 150 bằng bao nhiêu?", new String[]{"316", "318", "314", "321"}, 0, "466 − 150 = 316."));
    data.add(new Question(0, "261 + 83 bằng bao nhiêu?", new String[]{"344", "346", "342", "349"}, 0, "261 + 83 = 344."));
    data.add(new Question(0, "477 − 155 bằng bao nhiêu?", new String[]{"322", "324", "320", "327"}, 0, "477 − 155 = 322."));
    data.add(new Question(0, "280 + 90 bằng bao nhiêu?", new String[]{"370", "372", "368", "375"}, 0, "280 + 90 = 370."));
    data.add(new Question(0, "488 − 160 bằng bao nhiêu?", new String[]{"328", "330", "326", "333"}, 0, "488 − 160 = 328."));
    data.add(new Question(0, "299 + 97 bằng bao nhiêu?", new String[]{"396", "398", "394", "401"}, 0, "299 + 97 = 396."));
    data.add(new Question(0, "499 − 165 bằng bao nhiêu?", new String[]{"334", "336", "332", "339"}, 0, "499 − 165 = 334."));
    data.add(new Question(0, "318 + 104 bằng bao nhiêu?", new String[]{"422", "424", "420", "427"}, 0, "318 + 104 = 422."));
    data.add(new Question(0, "510 − 170 bằng bao nhiêu?", new String[]{"340", "342", "338", "345"}, 0, "510 − 170 = 340."));
    data.add(new Question(0, "337 + 111 bằng bao nhiêu?", new String[]{"448", "450", "446", "453"}, 0, "337 + 111 = 448."));
    data.add(new Question(0, "521 − 175 bằng bao nhiêu?", new String[]{"346", "348", "344", "351"}, 0, "521 − 175 = 346."));
    data.add(new Question(0, "356 + 118 bằng bao nhiêu?", new String[]{"474", "476", "472", "479"}, 0, "356 + 118 = 474."));
    data.add(new Question(0, "532 − 180 bằng bao nhiêu?", new String[]{"352", "354", "350", "357"}, 0, "532 − 180 = 352."));
    data.add(new Question(0, "375 + 125 bằng bao nhiêu?", new String[]{"500", "502", "498", "505"}, 0, "375 + 125 = 500."));
    data.add(new Question(0, "543 − 185 bằng bao nhiêu?", new String[]{"358", "360", "356", "363"}, 0, "543 − 185 = 358."));
    data.add(new Question(0, "394 + 132 bằng bao nhiêu?", new String[]{"526", "528", "524", "531"}, 0, "394 + 132 = 526."));
    data.add(new Question(0, "554 − 190 bằng bao nhiêu?", new String[]{"364", "366", "362", "369"}, 0, "554 − 190 = 364."));
    data.add(new Question(0, "413 + 139 bằng bao nhiêu?", new String[]{"552", "554", "550", "557"}, 0, "413 + 139 = 552."));
    data.add(new Question(0, "565 − 195 bằng bao nhiêu?", new String[]{"370", "372", "368", "375"}, 0, "565 − 195 = 370."));
    data.add(new Question(0, "Hình chữ nhật dài 7 cm, rộng 4 cm. Chu vi bằng bao nhiêu cm?", new String[]{"22", "24", "20", "27"}, 0, "Chu vi = (7 + 4) × 2 = 22 cm."));
    data.add(new Question(0, "Hình chữ nhật dài 8 cm, rộng 5 cm. Chu vi bằng bao nhiêu cm?", new String[]{"26", "28", "24", "31"}, 0, "Chu vi = (8 + 5) × 2 = 26 cm."));
    data.add(new Question(0, "Hình chữ nhật dài 9 cm, rộng 6 cm. Chu vi bằng bao nhiêu cm?", new String[]{"30", "32", "28", "35"}, 0, "Chu vi = (9 + 6) × 2 = 30 cm."));
    data.add(new Question(0, "Hình chữ nhật dài 10 cm, rộng 7 cm. Chu vi bằng bao nhiêu cm?", new String[]{"34", "36", "32", "39"}, 0, "Chu vi = (10 + 7) × 2 = 34 cm."));
    data.add(new Question(0, "Hình chữ nhật dài 11 cm, rộng 8 cm. Chu vi bằng bao nhiêu cm?", new String[]{"38", "40", "36", "43"}, 0, "Chu vi = (11 + 8) × 2 = 38 cm."));
    data.add(new Question(0, "Hình chữ nhật dài 12 cm, rộng 4 cm. Chu vi bằng bao nhiêu cm?", new String[]{"32", "34", "30", "37"}, 0, "Chu vi = (12 + 4) × 2 = 32 cm."));
    data.add(new Question(0, "Hình chữ nhật dài 13 cm, rộng 5 cm. Chu vi bằng bao nhiêu cm?", new String[]{"36", "38", "34", "41"}, 0, "Chu vi = (13 + 5) × 2 = 36 cm."));
    data.add(new Question(0, "Hình chữ nhật dài 14 cm, rộng 6 cm. Chu vi bằng bao nhiêu cm?", new String[]{"40", "42", "38", "45"}, 0, "Chu vi = (14 + 6) × 2 = 40 cm."));
    data.add(new Question(0, "Hình chữ nhật dài 15 cm, rộng 7 cm. Chu vi bằng bao nhiêu cm?", new String[]{"44", "46", "42", "49"}, 0, "Chu vi = (15 + 7) × 2 = 44 cm."));
    data.add(new Question(0, "Hình chữ nhật dài 16 cm, rộng 8 cm. Chu vi bằng bao nhiêu cm?", new String[]{"48", "50", "46", "53"}, 0, "Chu vi = (16 + 8) × 2 = 48 cm."));
    data.add(new Question(0, "Hình chữ nhật dài 17 cm, rộng 4 cm. Chu vi bằng bao nhiêu cm?", new String[]{"42", "44", "40", "47"}, 0, "Chu vi = (17 + 4) × 2 = 42 cm."));
    data.add(new Question(0, "Hình chữ nhật dài 18 cm, rộng 5 cm. Chu vi bằng bao nhiêu cm?", new String[]{"46", "48", "44", "51"}, 0, "Chu vi = (18 + 5) × 2 = 46 cm."));
    data.add(new Question(0, "Có 32 chiếc kẹo chia đều cho 2 bạn. Mỗi bạn được mấy chiếc?", new String[]{"16", "18", "14", "21"}, 0, "32 : 2 = 16 chiếc."));
    data.add(new Question(0, "Có 54 chiếc kẹo chia đều cho 3 bạn. Mỗi bạn được mấy chiếc?", new String[]{"18", "20", "16", "23"}, 0, "54 : 3 = 18 chiếc."));
    data.add(new Question(0, "Có 80 chiếc kẹo chia đều cho 4 bạn. Mỗi bạn được mấy chiếc?", new String[]{"20", "22", "18", "25"}, 0, "80 : 4 = 20 chiếc."));
    data.add(new Question(0, "Có 110 chiếc kẹo chia đều cho 5 bạn. Mỗi bạn được mấy chiếc?", new String[]{"22", "24", "20", "27"}, 0, "110 : 5 = 22 chiếc."));
    data.add(new Question(0, "Có 48 chiếc kẹo chia đều cho 2 bạn. Mỗi bạn được mấy chiếc?", new String[]{"24", "26", "22", "29"}, 0, "48 : 2 = 24 chiếc."));
    data.add(new Question(0, "Có 78 chiếc kẹo chia đều cho 3 bạn. Mỗi bạn được mấy chiếc?", new String[]{"26", "28", "24", "31"}, 0, "78 : 3 = 26 chiếc."));
    data.add(new Question(0, "Có 112 chiếc kẹo chia đều cho 4 bạn. Mỗi bạn được mấy chiếc?", new String[]{"28", "30", "26", "33"}, 0, "112 : 4 = 28 chiếc."));
    data.add(new Question(0, "Có 150 chiếc kẹo chia đều cho 5 bạn. Mỗi bạn được mấy chiếc?", new String[]{"30", "32", "28", "35"}, 0, "150 : 5 = 30 chiếc."));
    data.add(new Question(0, "Có 64 chiếc kẹo chia đều cho 2 bạn. Mỗi bạn được mấy chiếc?", new String[]{"32", "34", "30", "37"}, 0, "64 : 2 = 32 chiếc."));
    data.add(new Question(0, "Có 102 chiếc kẹo chia đều cho 3 bạn. Mỗi bạn được mấy chiếc?", new String[]{"34", "36", "32", "39"}, 0, "102 : 3 = 34 chiếc."));
    data.add(new Question(2, "Anna has 18 stickers and gives 4 away. How many stickers are left?", new String[]{"14", "16", "12", "19"}, 0, "18 − 4 = 14 stickers."));
    data.add(new Question(2, "Tom has 21 stickers and gives 5 away. How many stickers are left?", new String[]{"16", "18", "14", "21"}, 0, "21 − 5 = 16 stickers."));
    data.add(new Question(2, "Ben has 24 stickers and gives 6 away. How many stickers are left?", new String[]{"18", "20", "16", "23"}, 0, "24 − 6 = 18 stickers."));
    data.add(new Question(2, "Lily has 27 stickers and gives 7 away. How many stickers are left?", new String[]{"20", "22", "18", "25"}, 0, "27 − 7 = 20 stickers."));
    data.add(new Question(2, "Mai has 30 stickers and gives 8 away. How many stickers are left?", new String[]{"22", "24", "20", "27"}, 0, "30 − 8 = 22 stickers."));
    data.add(new Question(2, "Sam has 33 stickers and gives 9 away. How many stickers are left?", new String[]{"24", "26", "22", "29"}, 0, "33 − 9 = 24 stickers."));
    data.add(new Question(2, "Lucy has 36 stickers and gives 10 away. How many stickers are left?", new String[]{"26", "28", "24", "31"}, 0, "36 − 10 = 26 stickers."));
    data.add(new Question(2, "Jack has 39 stickers and gives 11 away. How many stickers are left?", new String[]{"28", "30", "26", "33"}, 0, "39 − 11 = 28 stickers."));
    data.add(new Question(2, "Jane has 42 stickers and gives 12 away. How many stickers are left?", new String[]{"30", "32", "28", "35"}, 0, "42 − 12 = 30 stickers."));
    data.add(new Question(2, "Max has 45 stickers and gives 4 away. How many stickers are left?", new String[]{"41", "43", "39", "46"}, 0, "45 − 4 = 41 stickers."));
    data.add(new Question(2, "Anna has 48 stickers and gives 5 away. How many stickers are left?", new String[]{"43", "45", "41", "48"}, 0, "48 − 5 = 43 stickers."));
    data.add(new Question(2, "Tom has 51 stickers and gives 6 away. How many stickers are left?", new String[]{"45", "47", "43", "50"}, 0, "51 − 6 = 45 stickers."));
    data.add(new Question(2, "Ben has 54 stickers and gives 7 away. How many stickers are left?", new String[]{"47", "49", "45", "52"}, 0, "54 − 7 = 47 stickers."));
    data.add(new Question(2, "Lily has 57 stickers and gives 8 away. How many stickers are left?", new String[]{"49", "51", "47", "54"}, 0, "57 − 8 = 49 stickers."));
    data.add(new Question(2, "Mai has 60 stickers and gives 9 away. How many stickers are left?", new String[]{"51", "53", "49", "56"}, 0, "60 − 9 = 51 stickers."));
    data.add(new Question(2, "Sam has 63 stickers and gives 10 away. How many stickers are left?", new String[]{"53", "55", "51", "58"}, 0, "63 − 10 = 53 stickers."));
    data.add(new Question(2, "Lucy has 66 stickers and gives 11 away. How many stickers are left?", new String[]{"55", "57", "53", "60"}, 0, "66 − 11 = 55 stickers."));
    data.add(new Question(2, "Jack has 69 stickers and gives 12 away. How many stickers are left?", new String[]{"57", "59", "55", "62"}, 0, "69 − 12 = 57 stickers."));
    data.add(new Question(2, "Jane has 72 stickers and gives 4 away. How many stickers are left?", new String[]{"68", "70", "66", "73"}, 0, "72 − 4 = 68 stickers."));
    data.add(new Question(2, "Max has 75 stickers and gives 5 away. How many stickers are left?", new String[]{"70", "72", "68", "75"}, 0, "75 − 5 = 70 stickers."));
    data.add(new Question(2, "Anna has 78 stickers and gives 6 away. How many stickers are left?", new String[]{"72", "74", "70", "77"}, 0, "78 − 6 = 72 stickers."));
    data.add(new Question(2, "Tom has 81 stickers and gives 7 away. How many stickers are left?", new String[]{"74", "76", "72", "79"}, 0, "81 − 7 = 74 stickers."));
    data.add(new Question(2, "Ben has 84 stickers and gives 8 away. How many stickers are left?", new String[]{"76", "78", "74", "81"}, 0, "84 − 8 = 76 stickers."));
    data.add(new Question(2, "Lily has 87 stickers and gives 9 away. How many stickers are left?", new String[]{"78", "80", "76", "83"}, 0, "87 − 9 = 78 stickers."));
    data.add(new Question(2, "There are 3 boxes with 2 pencils in each box. How many pencils are there?", new String[]{"6", "8", "4", "11"}, 0, "3 × 2 = 6 pencils."));
    data.add(new Question(2, "There are 4 boxes with 3 pencils in each box. How many pencils are there?", new String[]{"12", "14", "10", "17"}, 0, "4 × 3 = 12 pencils."));
    data.add(new Question(2, "There are 5 boxes with 4 pencils in each box. How many pencils are there?", new String[]{"20", "22", "18", "25"}, 0, "5 × 4 = 20 pencils."));
    data.add(new Question(2, "There are 6 boxes with 5 pencils in each box. How many pencils are there?", new String[]{"30", "32", "28", "35"}, 0, "6 × 5 = 30 pencils."));
    data.add(new Question(2, "There are 7 boxes with 2 pencils in each box. How many pencils are there?", new String[]{"14", "16", "12", "19"}, 0, "7 × 2 = 14 pencils."));
    data.add(new Question(2, "There are 8 boxes with 3 pencils in each box. How many pencils are there?", new String[]{"24", "26", "22", "29"}, 0, "8 × 3 = 24 pencils."));
    data.add(new Question(2, "There are 9 boxes with 4 pencils in each box. How many pencils are there?", new String[]{"36", "38", "34", "41"}, 0, "9 × 4 = 36 pencils."));
    data.add(new Question(2, "There are 3 boxes with 6 pencils in each box. How many pencils are there?", new String[]{"18", "20", "16", "23"}, 0, "3 × 6 = 18 pencils."));
    data.add(new Question(2, "There are 4 boxes with 3 pencils in each box. How many pencils are there?", new String[]{"12", "14", "10", "17"}, 0, "4 × 3 = 12 pencils."));
    data.add(new Question(2, "There are 5 boxes with 4 pencils in each box. How many pencils are there?", new String[]{"20", "22", "18", "25"}, 0, "5 × 4 = 20 pencils."));
    data.add(new Question(2, "There are 6 boxes with 5 pencils in each box. How many pencils are there?", new String[]{"30", "32", "28", "35"}, 0, "6 × 5 = 30 pencils."));
    data.add(new Question(2, "There are 7 boxes with 6 pencils in each box. How many pencils are there?", new String[]{"42", "44", "40", "47"}, 0, "7 × 6 = 42 pencils."));
    data.add(new Question(2, "There are 8 boxes with 3 pencils in each box. How many pencils are there?", new String[]{"24", "26", "22", "29"}, 0, "8 × 3 = 24 pencils."));
    data.add(new Question(2, "There are 9 boxes with 4 pencils in each box. How many pencils are there?", new String[]{"36", "38", "34", "41"}, 0, "9 × 4 = 36 pencils."));
    data.add(new Question(2, "There are 3 boxes with 6 pencils in each box. How many pencils are there?", new String[]{"18", "20", "16", "23"}, 0, "3 × 6 = 18 pencils."));
    data.add(new Question(2, "There are 4 boxes with 7 pencils in each box. How many pencils are there?", new String[]{"28", "30", "26", "33"}, 0, "4 × 7 = 28 pencils."));
    data.add(new Question(2, "There are 5 boxes with 4 pencils in each box. How many pencils are there?", new String[]{"20", "22", "18", "25"}, 0, "5 × 4 = 20 pencils."));
    data.add(new Question(2, "There are 6 boxes with 5 pencils in each box. How many pencils are there?", new String[]{"30", "32", "28", "35"}, 0, "6 × 5 = 30 pencils."));
    data.add(new Question(2, "There are 7 boxes with 6 pencils in each box. How many pencils are there?", new String[]{"42", "44", "40", "47"}, 0, "7 × 6 = 42 pencils."));
    data.add(new Question(2, "There are 8 boxes with 7 pencils in each box. How many pencils are there?", new String[]{"56", "58", "54", "61"}, 0, "8 × 7 = 56 pencils."));
    data.add(new Question(2, "Anna has 24 marbles and gets 6 more. How many marbles now?", new String[]{"30", "32", "28", "35"}, 0, "24 + 6 = 30 marbles."));
    data.add(new Question(2, "Tom has 27 marbles and gets 7 more. How many marbles now?", new String[]{"34", "36", "32", "39"}, 0, "27 + 7 = 34 marbles."));
    data.add(new Question(2, "Ben has 30 marbles and gets 8 more. How many marbles now?", new String[]{"38", "40", "36", "43"}, 0, "30 + 8 = 38 marbles."));
    data.add(new Question(2, "Lily has 33 marbles and gets 9 more. How many marbles now?", new String[]{"42", "44", "40", "47"}, 0, "33 + 9 = 42 marbles."));
    data.add(new Question(2, "Mai has 36 marbles and gets 10 more. How many marbles now?", new String[]{"46", "48", "44", "51"}, 0, "36 + 10 = 46 marbles."));
    data.add(new Question(2, "Sam has 39 marbles and gets 6 more. How many marbles now?", new String[]{"45", "47", "43", "50"}, 0, "39 + 6 = 45 marbles."));
    data.add(new Question(2, "Lucy has 42 marbles and gets 7 more. How many marbles now?", new String[]{"49", "51", "47", "54"}, 0, "42 + 7 = 49 marbles."));
    data.add(new Question(2, "Jack has 45 marbles and gets 8 more. How many marbles now?", new String[]{"53", "55", "51", "58"}, 0, "45 + 8 = 53 marbles."));
    data.add(new Question(2, "Jane has 48 marbles and gets 9 more. How many marbles now?", new String[]{"57", "59", "55", "62"}, 0, "48 + 9 = 57 marbles."));
    data.add(new Question(2, "Max has 51 marbles and gets 10 more. How many marbles now?", new String[]{"61", "63", "59", "66"}, 0, "51 + 10 = 61 marbles."));
    data.add(new Question(2, "Anna has 54 marbles and gets 6 more. How many marbles now?", new String[]{"60", "62", "58", "65"}, 0, "54 + 6 = 60 marbles."));
    data.add(new Question(2, "Tom has 57 marbles and gets 7 more. How many marbles now?", new String[]{"64", "66", "62", "69"}, 0, "57 + 7 = 64 marbles."));
    data.add(new Question(2, "Ben has 60 marbles and gets 8 more. How many marbles now?", new String[]{"68", "70", "66", "73"}, 0, "60 + 8 = 68 marbles."));
    data.add(new Question(2, "Lily has 63 marbles and gets 9 more. How many marbles now?", new String[]{"72", "74", "70", "77"}, 0, "63 + 9 = 72 marbles."));
    data.add(new Question(2, "Mai has 66 marbles and gets 10 more. How many marbles now?", new String[]{"76", "78", "74", "81"}, 0, "66 + 10 = 76 marbles."));
    data.add(new Question(2, "Sam has 69 marbles and gets 6 more. How many marbles now?", new String[]{"75", "77", "73", "80"}, 0, "69 + 6 = 75 marbles."));
    data.add(new Question(2, "12 apples are shared equally among 3 children. How many apples does each child get?", new String[]{"4", "6", "2", "9"}, 0, "12 ÷ 3 = 4 apples."));
    data.add(new Question(2, "20 apples are shared equally among 4 children. How many apples does each child get?", new String[]{"5", "7", "3", "10"}, 0, "20 ÷ 4 = 5 apples."));
    data.add(new Question(2, "30 apples are shared equally among 5 children. How many apples does each child get?", new String[]{"6", "8", "4", "11"}, 0, "30 ÷ 5 = 6 apples."));
    data.add(new Question(2, "42 apples are shared equally among 6 children. How many apples does each child get?", new String[]{"7", "9", "5", "12"}, 0, "42 ÷ 6 = 7 apples."));
    data.add(new Question(2, "56 apples are shared equally among 7 children. How many apples does each child get?", new String[]{"8", "10", "6", "13"}, 0, "56 ÷ 7 = 8 apples."));
    data.add(new Question(2, "27 apples are shared equally among 3 children. How many apples does each child get?", new String[]{"9", "11", "7", "14"}, 0, "27 ÷ 3 = 9 apples."));
    data.add(new Question(2, "40 apples are shared equally among 4 children. How many apples does each child get?", new String[]{"10", "12", "8", "15"}, 0, "40 ÷ 4 = 10 apples."));
    data.add(new Question(2, "20 apples are shared equally among 5 children. How many apples does each child get?", new String[]{"4", "6", "2", "9"}, 0, "20 ÷ 5 = 4 apples."));
    data.add(new Question(2, "30 apples are shared equally among 6 children. How many apples does each child get?", new String[]{"5", "7", "3", "10"}, 0, "30 ÷ 6 = 5 apples."));
    data.add(new Question(2, "42 apples are shared equally among 7 children. How many apples does each child get?", new String[]{"6", "8", "4", "11"}, 0, "42 ÷ 7 = 6 apples."));
    data.add(new Question(2, "21 apples are shared equally among 3 children. How many apples does each child get?", new String[]{"7", "9", "5", "12"}, 0, "21 ÷ 3 = 7 apples."));
    data.add(new Question(2, "32 apples are shared equally among 4 children. How many apples does each child get?", new String[]{"8", "10", "6", "13"}, 0, "32 ÷ 4 = 8 apples."));
    data.add(new Question(2, "45 apples are shared equally among 5 children. How many apples does each child get?", new String[]{"9", "11", "7", "14"}, 0, "45 ÷ 5 = 9 apples."));
    data.add(new Question(2, "60 apples are shared equally among 6 children. How many apples does each child get?", new String[]{"10", "12", "8", "15"}, 0, "60 ÷ 6 = 10 apples."));
    data.add(new Question(2, "28 apples are shared equally among 7 children. How many apples does each child get?", new String[]{"4", "6", "2", "9"}, 0, "28 ÷ 7 = 4 apples."));
    data.add(new Question(2, "A square has sides of 4 cm. What is its perimeter in cm?", new String[]{"16", "18", "14", "21"}, 0, "A square has four equal sides: 4 × 4 = 16 cm."));
    data.add(new Question(2, "A square has sides of 5 cm. What is its perimeter in cm?", new String[]{"20", "22", "18", "25"}, 0, "A square has four equal sides: 5 × 4 = 20 cm."));
    data.add(new Question(2, "A square has sides of 6 cm. What is its perimeter in cm?", new String[]{"24", "26", "22", "29"}, 0, "A square has four equal sides: 6 × 4 = 24 cm."));
    data.add(new Question(2, "A square has sides of 7 cm. What is its perimeter in cm?", new String[]{"28", "30", "26", "33"}, 0, "A square has four equal sides: 7 × 4 = 28 cm."));
    data.add(new Question(2, "A square has sides of 8 cm. What is its perimeter in cm?", new String[]{"32", "34", "30", "37"}, 0, "A square has four equal sides: 8 × 4 = 32 cm."));
    data.add(new Question(2, "A square has sides of 9 cm. What is its perimeter in cm?", new String[]{"36", "38", "34", "41"}, 0, "A square has four equal sides: 9 × 4 = 36 cm."));
    data.add(new Question(2, "A square has sides of 10 cm. What is its perimeter in cm?", new String[]{"40", "42", "38", "45"}, 0, "A square has four equal sides: 10 × 4 = 40 cm."));
    data.add(new Question(2, "A square has sides of 11 cm. What is its perimeter in cm?", new String[]{"44", "46", "42", "49"}, 0, "A square has four equal sides: 11 × 4 = 44 cm."));
    data.add(new Question(2, "A square has sides of 12 cm. What is its perimeter in cm?", new String[]{"48", "50", "46", "53"}, 0, "A square has four equal sides: 12 × 4 = 48 cm."));
    data.add(new Question(2, "A square has sides of 13 cm. What is its perimeter in cm?", new String[]{"52", "54", "50", "57"}, 0, "A square has four equal sides: 13 × 4 = 52 cm."));
    data.add(new Question(1, "Which animal can fly?", new String[]{"Bird", "Cat", "Dog", "Rabbit"}, 0, "A bird can fly."));
    data.add(new Question(1, "Which animal lives in water?", new String[]{"Fish", "Horse", "Cat", "Chicken"}, 0, "Fish live in water."));
    data.add(new Question(1, "What do you use to write in a notebook?", new String[]{"Pencil", "Spoon", "Ball", "Brush"}, 0, "A pencil is used for writing."));
    data.add(new Question(1, "Which word means 'mẹ'?", new String[]{"Mother", "Brother", "Sister", "Father"}, 0, "Mother means mẹ."));
    data.add(new Question(1, "Which word means 'bố'?", new String[]{"Father", "Mother", "Sister", "Aunt"}, 0, "Father means bố."));
    data.add(new Question(1, "Which word means 'trường học'?", new String[]{"School", "Hospital", "Market", "Library"}, 0, "School means trường học."));
    data.add(new Question(1, "Which season is usually the coldest?", new String[]{"Winter", "Summer", "Spring", "Autumn"}, 0, "Winter is generally the coldest season."));
    data.add(new Question(1, "What color is a ripe banana usually?", new String[]{"Yellow", "Purple", "Blue", "Black"}, 0, "Ripe bananas are usually yellow."));
    data.add(new Question(1, "What is the opposite of 'big'?", new String[]{"Small", "Tall", "Long", "Fast"}, 0, "Small is the opposite of big."));
    data.add(new Question(1, "What is the opposite of 'hot'?", new String[]{"Cold", "Warm", "Dry", "Soft"}, 0, "Cold is the opposite of hot."));
    data.add(new Question(1, "Choose the correct sentence.", new String[]{"She likes milk.", "She like milk.", "She liking milk.", "She are like milk."}, 0, "She likes milk uses the correct third-person verb."));
    data.add(new Question(1, "Choose the correct sentence.", new String[]{"He has a bike.", "He have a bike.", "He having a bike.", "He are a bike."}, 0, "With he, use has."));
    data.add(new Question(1, "Choose the correct sentence.", new String[]{"They are happy.", "They is happy.", "They am happy.", "They be happy."}, 0, "They takes the verb are."));
    data.add(new Question(1, "Choose the correct question.", new String[]{"How old are you?", "How old is you?", "How old am you?", "How old you is?"}, 0, "Are is used with you."));
    data.add(new Question(1, "What is the plural of 'box'?", new String[]{"Boxes", "Boxs", "Boxies", "Boxen"}, 0, "Box becomes boxes in the plural."));
    data.add(new Question(1, "What is the plural of 'child'?", new String[]{"Children", "Childs", "Childes", "Childrens"}, 0, "The plural of child is children."));
    data.add(new Question(1, "What is the plural of 'mouse'?", new String[]{"Mice", "Mouses", "Mices", "Mousees"}, 0, "The irregular plural of mouse is mice."));
    data.add(new Question(1, "What do you wear on your feet?", new String[]{"Shoes", "Gloves", "Scarf", "Hat"}, 0, "Shoes are worn on feet."));
    data.add(new Question(1, "What do you use to tell the time?", new String[]{"Clock", "Mirror", "Plate", "Blanket"}, 0, "A clock tells the time."));
    data.add(new Question(1, "Which word is a fruit?", new String[]{"Apple", "Carrot", "Potato", "Onion"}, 0, "An apple is a fruit."));
    data.add(new Question(1, "Which word is a vegetable?", new String[]{"Carrot", "Mango", "Banana", "Grape"}, 0, "A carrot is a vegetable."));
    data.add(new Question(1, "Which activity do you do with your eyes?", new String[]{"Read", "Listen", "Smell", "Taste"}, 0, "You use your eyes to read."));
    data.add(new Question(1, "Where do you borrow books?", new String[]{"Library", "Cinema", "Airport", "Bakery"}, 0, "Libraries lend books."));
    data.add(new Question(1, "Which day comes after Monday?", new String[]{"Tuesday", "Wednesday", "Thursday", "Sunday"}, 0, "Tuesday follows Monday."));
    data.add(new Question(1, "Which month comes after March?", new String[]{"April", "May", "June", "February"}, 0, "April follows March."));
    data.add(new Question(1, "What do bees make?", new String[]{"Honey", "Butter", "Cheese", "Bread"}, 0, "Bees make honey."));
    data.add(new Question(1, "What is a young dog called?", new String[]{"Puppy", "Kitten", "Calf", "Chick"}, 0, "A young dog is a puppy."));
    data.add(new Question(1, "Choose the correct answer: I ___ eight years old.", new String[]{"am", "is", "are", "be"}, 0, "I am eight years old."));
    data.add(new Question(1, "Choose the correct answer: We ___ friends.", new String[]{"are", "is", "am", "be"}, 0, "We are friends."));
    data.add(new Question(1, "Choose the correct answer: There ___ two books.", new String[]{"are", "is", "am", "be"}, 0, "Use are with two books."));
    data.add(new Question(1, "Choose the correct answer: The cat is ___ the table. (below it)", new String[]{"under", "on", "above", "beside"}, 0, "Under means below."));
    data.add(new Question(1, "Which word describes a person who is not sad?", new String[]{"Happy", "Hungry", "Angry", "Sleepy"}, 0, "Happy is the opposite of sad."));
    data.add(new Question(1, "What does 'Good morning' mean?", new String[]{"Chào buổi sáng", "Chúc ngủ ngon", "Tạm biệt", "Chào buổi tối"}, 0, "Good morning is a morning greeting."));
    data.add(new Question(3, "Từ nào dưới đây chỉ hoạt động?", new String[]{"Nhảy", "Đỏ", "Đẹp", "Cao"}, 0, "Nhảy là một hoạt động."));
    data.add(new Question(3, "Từ nào dưới đây chỉ đặc điểm?", new String[]{"Chăm chỉ", "Viết", "Đọc", "Chạy"}, 0, "Chăm chỉ chỉ đặc điểm."));
    data.add(new Question(3, "Từ nào dưới đây chỉ sự vật?", new String[]{"Bông hoa", "Nhanh", "Hát", "Vui"}, 0, "Bông hoa là sự vật."));
    data.add(new Question(3, "Từ nào dưới đây chỉ hoạt động?", new String[]{"Quét nhà", "Màu xanh", "Tròn trịa", "Cao lớn"}, 0, "Quét nhà là hoạt động."));
    data.add(new Question(3, "Từ nào dưới đây chỉ đặc điểm?", new String[]{"Rộng rãi", "Chạy bộ", "Cây bàng", "Học bài"}, 0, "Rộng rãi chỉ đặc điểm."));
    data.add(new Question(3, "Từ nào dưới đây chỉ sự vật?", new String[]{"Dòng sông", "Vui vẻ", "Bước đi", "Chăm ngoan"}, 0, "Dòng sông là sự vật."));
    data.add(new Question(3, "Trong câu 'Bạn Lan đang đọc sách', từ nào chỉ hoạt động?", new String[]{"đọc", "Lan", "sách", "bạn"}, 0, "Đọc là hoạt động của bạn Lan."));
    data.add(new Question(3, "Trong câu 'Bầu trời hôm nay rất xanh', từ nào chỉ đặc điểm?", new String[]{"xanh", "trời", "hôm", "nay"}, 0, "Xanh chỉ đặc điểm của bầu trời."));
    data.add(new Question(3, "Trong câu 'Chú mèo ngủ trên ghế', từ nào chỉ hoạt động?", new String[]{"ngủ", "chú", "mèo", "ghế"}, 0, "Ngủ là hoạt động của chú mèo."));
    data.add(new Question(3, "Câu nào là câu hỏi?", new String[]{"Bạn đã ăn cơm chưa?", "Em đi học.", "Trời đẹp quá!", "Hãy ngồi xuống!"}, 0, "Dấu hỏi dùng để kết thúc câu hỏi."));
    data.add(new Question(3, "Câu nào là câu cảm?", new String[]{"Ôi, bông hoa đẹp quá!", "Em trồng hoa.", "Bạn trồng hoa à?", "Hãy tưới hoa."}, 0, "Câu cảm thể hiện cảm xúc."));
    data.add(new Question(3, "Câu nào là câu khiến?", new String[]{"Hãy đóng cửa giúp mình!", "Cửa đã đóng.", "Cửa này đẹp quá!", "Ai đóng cửa?"}, 0, "Câu khiến dùng để yêu cầu, đề nghị."));
    data.add(new Question(3, "Dấu nào kết thúc câu hỏi?", new String[]{"Dấu chấm hỏi (?)", "Dấu chấm (.)", "Dấu phẩy (,)", "Dấu hai chấm (:)"}, 0, "Câu hỏi thường kết thúc bằng dấu chấm hỏi."));
    data.add(new Question(3, "Dấu nào kết thúc câu cảm thán?", new String[]{"Dấu chấm than (!)", "Dấu phẩy (,)", "Dấu chấm hỏi (?)", "Dấu hai chấm (:)"}, 0, "Câu cảm thường dùng dấu chấm than."));
    data.add(new Question(3, "Từ nào đồng nghĩa với 'siêng năng'?", new String[]{"Chăm chỉ", "Lười biếng", "Cẩu thả", "Chậm chạp"}, 0, "Siêng năng nghĩa là chăm chỉ."));
    data.add(new Question(3, "Từ nào trái nghĩa với 'vui vẻ'?", new String[]{"Buồn bã", "Hớn hở", "Phấn khởi", "Hân hoan"}, 0, "Buồn bã trái nghĩa với vui vẻ."));
    data.add(new Question(3, "Từ nào trái nghĩa với 'dũng cảm'?", new String[]{"Nhút nhát", "Can đảm", "Gan dạ", "Mạnh dạn"}, 0, "Nhút nhát trái nghĩa với dũng cảm."));
    data.add(new Question(3, "Từ nào đồng nghĩa với 'can đảm'?", new String[]{"Dũng cảm", "Sợ sệt", "Lo lắng", "Bối rối"}, 0, "Can đảm nghĩa là dũng cảm."));
    data.add(new Question(3, "Điền từ phù hợp: 'Vì trời mưa ___ em mang áo mưa.'", new String[]{"nên", "nhưng", "hoặc", "và"}, 0, "Vì... nên... chỉ quan hệ nguyên nhân – kết quả."));
    data.add(new Question(3, "Điền từ phù hợp: 'Nếu chăm học ___ em sẽ tiến bộ.'", new String[]{"thì", "nhưng", "hoặc", "mà"}, 0, "Nếu... thì... diễn tả điều kiện và kết quả."));
    data.add(new Question(3, "Điền từ phù hợp: 'Em đánh răng ___ khi đi ngủ.'", new String[]{"trước", "sau", "giữa", "cạnh"}, 0, "Đánh răng trước khi đi ngủ là cách dùng hợp lý."));
    data.add(new Question(3, "Trong câu 'Những bông hoa đỏ rực', từ nào chỉ đặc điểm?", new String[]{"đỏ rực", "bông hoa", "những", "hoa"}, 0, "Đỏ rực diễn tả màu sắc của hoa."));
    data.add(new Question(3, "Trong câu 'Bé Minh đang vẽ tranh', từ nào chỉ hoạt động?", new String[]{"vẽ", "bé", "Minh", "tranh"}, 0, "Vẽ là hoạt động của Minh."));
    data.add(new Question(3, "Trong câu 'Con đường rất rộng', từ nào chỉ đặc điểm?", new String[]{"rộng", "đường", "con", "rất"}, 0, "Rộng miêu tả con đường."));
    data.add(new Question(3, "Trong câu 'Chim én bay trên trời', từ nào chỉ sự vật?", new String[]{"Chim én", "bay", "trên", "trời xanh"}, 0, "Chim én là con vật, thuộc nhóm từ chỉ sự vật."));
    data.add(new Question(3, "Cặp từ nào trái nghĩa nhau?", new String[]{"Cao – thấp", "Cao – lớn", "Vui – mừng", "Đẹp – xinh"}, 0, "Cao và thấp có nghĩa đối lập."));
    data.add(new Question(3, "Cặp từ nào đồng nghĩa nhau?", new String[]{"Chăm chỉ – siêng năng", "Cao – thấp", "Vui – buồn", "Nhanh – chậm"}, 0, "Chăm chỉ và siêng năng có nghĩa gần nhau."));
    data.add(new Question(3, "Tiếng nào có dấu hỏi?", new String[]{"nghỉ", "nghĩ", "nghi", "nghì"}, 0, "Nghỉ mang dấu hỏi; nghĩ mang dấu ngã."));
    data.add(new Question(3, "Tiếng nào có dấu ngã?", new String[]{"nghĩ", "nghỉ", "nghi", "nghì"}, 0, "Nghĩ mang dấu ngã."));
    data.add(new Question(3, "Từ nào viết đúng chính tả?", new String[]{"sạch sẽ", "sạch sẻ", "xạch sẽ", "sạch xẽ"}, 0, "Sạch sẽ viết bằng s và dấu ngã."));
    data.add(new Question(3, "Từ nào viết đúng chính tả?", new String[]{"chăm ngoan", "trăm ngoan", "chăm ngoang", "trăm ngoang"}, 0, "Chăm ngoan là cách viết đúng."));
    data.add(new Question(3, "Câu nào có dấu câu phù hợp?", new String[]{"Em tên là Minh.", "Em tên là Minh?", "Em tên là Minh,", "Em tên là Minh:"}, 0, "Câu kể hoàn chỉnh thường kết thúc bằng dấu chấm."));
    data.add(new Question(3, "Câu nào dùng chữ hoa đúng?", new String[]{"Hà Nội là thủ đô Việt Nam.", "hà nội là thủ đô Việt Nam.", "Hà nội là thủ đô Việt Nam.", "Hà Nội là thủ đô việt nam."}, 0, "Tên địa danh Hà Nội và tên nước Việt Nam phải viết hoa."));
    data.add(new Question(3, "Từ nào chỉ thời gian?", new String[]{"Buổi sáng", "Bàn học", "Ngọn núi", "Bông lúa"}, 0, "Buổi sáng chỉ một khoảng thời gian trong ngày."));
    data.add(new Question(3, "Từ nào chỉ nơi chốn?", new String[]{"Sân trường", "Chạy nhảy", "Vui vẻ", "Chăm sóc"}, 0, "Sân trường chỉ nơi chốn."));
    data.add(new Question(3, "Câu nào nói về hoạt động bảo vệ môi trường?", new String[]{"Nhặt rác bỏ đúng nơi quy định.", "Vứt rác xuống sông.", "Bẻ cành cây xanh.", "Đốt rác trong lớp."}, 0, "Bỏ rác đúng nơi quy định giúp bảo vệ môi trường."));
    return Collections.unmodifiableList(data);
  }

  // A shuffled deck per subject. No repeat within one subject until its deck is exhausted.
  public static final class Deck {
    private final Random random = new Random();
    private final ArrayList<Question>[] buckets;
    private int nextSubject;
    @SuppressWarnings("unchecked") public Deck() {
      buckets = (ArrayList<Question>[]) new ArrayList[4];
      for (int i=0;i<4;i++) buckets[i] = new ArrayList<>();
      nextSubject = random.nextInt(4);
    }
    public Question next() {
      int sub = nextSubject++ % 4; // balanced rotation: all 4 subjects each 4 questions
      if (buckets[sub].isEmpty()) {
        for (Question q : ALL) if (q.subject == sub) buckets[sub].add(q);
        Collections.shuffle(buckets[sub], random);
      }
      Question q = buckets[sub].remove(buckets[sub].size()-1);
      return q.shuffled(random);
    }
  }

  public static int count() { return ALL.size(); }
}
